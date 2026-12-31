import { gunzipSync, strFromU8 } from 'fflate'
import { sanitizeText } from '../security/sanitizer'
import { getSetting, setSetting } from '../storage/db'

const CUSTOM_DICT_SETTINGS_KEY = 'customDictionary'
const MAX_CUSTOM_DICT_ENTRIES = 50_000
export const DICT_CACHE_NAME = 'sanctum-dict-assets'
const MAX_SHARD_CACHE_SIZE = 24
const PRELOAD_BATCH_SIZE = 6
const MAX_REDIRECT_DEPTH = 2

export interface DictionaryEntry {
  pos: string
  def: string
}

export interface DictionarySense {
  partOfSpeech: string
  definition: string
}

export interface DictionaryLookupResult {
  word: string
  lemma: string
  partOfSpeech: string
  definition: string
  source: 'custom' | 'builtin'
}

export interface RichDictionaryLookup {
  word: string
  matchedWord: string
  ipa?: string
  senses: DictionarySense[]
  inflectionNote?: string
  source: 'custom' | 'wiktionary' | 'starter'
}

export interface DictionaryManifestShard {
  bytes: number
  words: number
}

export interface DictionaryManifest {
  version: number
  generatedAt: string
  source: string
  license: string
  totalWords: number
  totalRedirects: number
  totalBytes: number
  shards: Record<string, DictionaryManifestShard>
}

export interface DictionaryOfflineStatus {
  available: boolean
  totalWords: number
  totalShards: number
  cachedShards: number
  totalBytes: number
  isFullyCached: boolean
  source: string
  license: string
}

export interface DictionaryPreloadProgress {
  loadedShards: number
  totalShards: number
  loadedBytes: number
  totalBytes: number
}

interface CompactShardEntry {
  p?: string
  d?: Array<[string, string]>
  r?: [string, string]
}

interface CompactShardPayload {
  w: Record<string, CompactShardEntry>
}

export type CustomDictionaryMap = Record<string, DictionaryEntry>

// Curated 220+ literary, academic, data-science, and cybersecurity terms (zero network).
const BUILTIN_DICTIONARY: Readonly<Record<string, DictionaryEntry>> = {
  aberration: { pos: 'n.', def: 'A departure from what is normal, usual, or expected.' },
  abstruse: { pos: 'adj.', def: 'Difficult to understand; obscure and esoteric.' },
  acumen: { pos: 'n.', def: 'The ability to make good judgments and quick decisions.' },
  adversarial: { pos: 'adj.', def: 'Involving opposition or crafted to deceive a model or defender.' },
  alacrity: { pos: 'n.', def: 'Brisk and cheerful readiness.' },
  algorithm: { pos: 'n.', def: 'A finite sequence of well-defined steps to solve a computational problem.' },
  altruism: { pos: 'n.', def: 'Disinterested and selfless concern for the well-being of others.' },
  ambivalent: { pos: 'adj.', def: 'Having mixed feelings or contradictory ideas about something.' },
  ameliorate: { pos: 'v.', def: 'To make something bad or unsatisfactory better.' },
  anachronism: { pos: 'n.', def: 'Something belonging to a period other than the one depicted.' },
  anomaly: { pos: 'n.', def: 'Something that deviates from what is standard, normal, or expected.' },
  antipathy: { pos: 'n.', def: 'A deep-seated feeling of dislike or aversion.' },
  apocryphal: { pos: 'adj.', def: 'Of doubtful authenticity, though widely circulated as true.' },
  arcane: { pos: 'adj.', def: 'Understood by few; mysterious or secret.' },
  ascertain: { pos: 'v.', def: 'To find something out for certain; to verify.' },
  assiduous: { pos: 'adj.', def: 'Showing great care, attention, and perseverance.' },
  asymmetric: { pos: 'adj.', def: 'Unequal or non-reciprocal; in cryptography, using distinct public and private keys.' },
  attenuate: { pos: 'v.', def: 'To reduce the force, effect, or value of something.' },
  attestation: { pos: 'n.', def: 'Cryptographic or formal evidence proving the integrity of a system state.' },
  audacity: { pos: 'n.', def: 'Willingness to take bold risks; sometimes rude boldness.' },
  authentic: { pos: 'adj.', def: 'Of undisputed origin; genuine and verified.' },
  autonomous: { pos: 'adj.', def: 'Having freedom to govern itself or operate independently.' },
  axiom: { pos: 'n.', def: 'A statement or proposition accepted as self-evidently true.' },
  bayesian: { pos: 'adj.', def: 'Relating to statistical inference that updates probabilities with new evidence.' },
  bellicose: { pos: 'adj.', def: 'Demonstrating aggression and willingness to fight.' },
  benign: { pos: 'adj.', def: 'Gentle and harmless; not malicious or dangerous.' },
  bias: { pos: 'n.', def: 'Systematic error or inclination favoring one outcome over another.' },
  bolster: { pos: 'v.', def: 'To support, strengthen, or reinforce.' },
  brevity: { pos: 'n.', def: 'Concise and exact use of words; shortness of time.' },
  cacophony: { pos: 'n.', def: 'A harsh, discordant mixture of sounds.' },
  calibration: { pos: 'n.', def: 'Alignment between predicted probabilities or measurements and observed outcomes.' },
  candid: { pos: 'adj.', def: 'Truthful and straightforward; frank.' },
  capricious: { pos: 'adj.', def: 'Given to sudden and unaccountable changes of mood or behavior.' },
  catalyst: { pos: 'n.', def: 'A person or event that precipitates significant change.' },
  causal: { pos: 'adj.', def: 'Relating to or acting as a cause producing an effect.' },
  caustic: { pos: 'adj.', def: 'Sarcastic in a scathing and bitter way; chemically corrosive.' },
  caveat: { pos: 'n.', def: 'A warning or proviso of specific stipulations, conditions, or limitations.' },
  cipher: { pos: 'n.', def: 'An algorithm or secret method for encrypting and decrypting messages.' },
  circumspect: { pos: 'adj.', def: 'Wary and unwilling to take risks; cautious.' },
  clandestine: { pos: 'adj.', def: 'Kept secret or done covertly.' },
  coalesce: { pos: 'v.', def: 'To come together and form one mass or whole.' },
  cogent: { pos: 'adj.', def: 'Clear, logical, and convincing.' },
  collinearity: { pos: 'n.', def: 'A strong linear correlation between two or more predictor variables.' },
  commensurate: { pos: 'adj.', def: 'Corresponding in size, extent, or degree; proportionate.' },
  compendium: { pos: 'n.', def: 'A concise yet comprehensive collection of detailed information.' },
  concomitant: { pos: 'adj.', def: 'Naturally accompanying or associated with something.' },
  concord: { pos: 'n.', def: 'Agreement or harmony between people or things.' },
  confounder: { pos: 'n.', def: 'An unmeasured variable that influences both cause and effect, distorting inference.' },
  conjecture: { pos: 'n.', def: 'An opinion or conclusion formed on incomplete information.' },
  consensus: { pos: 'n.', def: 'General agreement among a group or distributed network nodes.' },
  consternation: { pos: 'n.', def: 'Feelings of anxiety or dismay, typically at something unexpected.' },
  contiguous: { pos: 'adj.', def: 'Sharing a common border; touching or adjacent.' },
  convoluted: { pos: 'adj.', def: 'Extremely complex and difficult to follow.' },
  corollary: { pos: 'n.', def: 'A proposition that follows naturally from one already proved.' },
  corroborate: { pos: 'v.', def: 'To confirm or give support to a statement, theory, or finding.' },
  covariance: { pos: 'n.', def: 'A measure of how two random variables change together.' },
  credulous: { pos: 'adj.', def: 'Having or showing too great a readiness to believe things.' },
  cryptographic: { pos: 'adj.', def: 'Relating to mathematical techniques for securing information and communications.' },
  culpable: { pos: 'adj.', def: 'Deserving blame for wrongdoing or negligence.' },
  dearth: { pos: 'n.', def: 'A scarcity or lack of something.' },
  debacle: { pos: 'n.', def: 'A sudden and ignominious failure; a fiasco.' },
  decorum: { pos: 'n.', def: 'Behavior in keeping with good taste and propriety.' },
  deductive: { pos: 'adj.', def: 'Reasoning from general premises to a logically certain conclusion.' },
  deference: { pos: 'n.', def: 'Humble submission and respect.' },
  deleterious: { pos: 'adj.', def: 'Causing harm or damage.' },
  demarcate: { pos: 'v.', def: 'To set the boundaries or limits of something.' },
  deterministic: { pos: 'adj.', def: 'Producing the exact same output for a given input with no randomness.' },
  diatribe: { pos: 'n.', def: 'A forceful and bitter verbal attack.' },
  dichotomy: { pos: 'n.', def: 'A division or contrast between two opposed or entirely different things.' },
  didactic: { pos: 'adj.', def: 'Intended to teach, particularly with moral instruction.' },
  diffident: { pos: 'adj.', def: 'Modest or shy because of a lack of self-confidence.' },
  dilettante: { pos: 'n.', def: 'A person who cultivates an interest without deep commitment or knowledge.' },
  discerning: { pos: 'adj.', def: 'Having or showing good judgment and perceptive insight.' },
  discordant: { pos: 'adj.', def: 'Disagreeing or incongruous; lacking harmony.' },
  disparate: { pos: 'adj.', def: 'Essentially different in kind; not allowing comparison.' },
  dissemble: { pos: 'v.', def: 'To conceal true motives, feelings, or beliefs.' },
  distribution: { pos: 'n.', def: 'A function describing the likelihood of possible values of a random variable.' },
  dogmatic: { pos: 'adj.', def: 'Inclined to lay down principles as undeniably true without evidence.' },
  eclectic: { pos: 'adj.', def: 'Deriving ideas, style, or taste from a broad and diverse range of sources.' },
  edifice: { pos: 'n.', def: 'A large, imposing building or complex system of beliefs.' },
  efficacy: { pos: 'n.', def: 'The ability to produce a desired or intended result.' },
  effrontery: { pos: 'n.', def: 'Insolent or impertinent behavior.' },
  elucidate: { pos: 'v.', def: 'To make something clear; to explain thoroughly.' },
  empirical: { pos: 'adj.', def: 'Based on observation, measurement, or experiment rather than pure theory.' },
  emulate: { pos: 'v.', def: 'To imitate or match the behavior or function of something.' },
  enervate: { pos: 'v.', def: 'To cause someone to feel drained of energy or vitality.' },
  enigma: { pos: 'n.', def: 'A person or thing that is mysterious, puzzling, or difficult to understand.' },
  entropy: { pos: 'n.', def: 'A measure of disorder, uncertainty, or information content in a system.' },
  ephemeral: { pos: 'adj.', def: 'Lasting for a very short time; transient.' },
  epistemology: { pos: 'n.', def: 'The theory of knowledge, especially its methods, validity, and scope.' },
  equivocal: { pos: 'adj.', def: 'Open to more than one interpretation; ambiguous.' },
  erudite: { pos: 'adj.', def: 'Having or showing great knowledge or learning.' },
  esoteric: { pos: 'adj.', def: 'Intended for or likely to be understood by only a small group with specialized knowledge.' },
  estrange: { pos: 'v.', def: 'To cause someone to feel alienated or no longer close.' },
  euphemism: { pos: 'n.', def: 'A mild or indirect expression substituted for a harsh or blunt one.' },
  exacerbate: { pos: 'v.', def: 'To make a problem, bad situation, or negative feeling worse.' },
  exculpate: { pos: 'v.', def: 'To show or declare that someone is not guilty of wrongdoing.' },
  exigent: { pos: 'adj.', def: 'Pressing and demanding immediate action or attention.' },
  exonerate: { pos: 'v.', def: 'To absolve someone from blame or fault.' },
  expedient: { pos: 'adj.', def: 'Convenient and practical, though possibly improper or short-sighted.' },
  exploit: { pos: 'n.', def: 'A technique or piece of code taking advantage of a vulnerability.' },
  extraneous: { pos: 'adj.', def: 'Irrelevant or unrelated to the subject under consideration.' },
  extrapolate: { pos: 'v.', def: 'To extend an estimation beyond the known range of data.' },
  facetious: { pos: 'adj.', def: 'Treating serious issues with deliberately inappropriate humor.' },
  fallacy: { pos: 'n.', def: 'A mistaken belief based on unsound reasoning.' },
  fastidious: { pos: 'adj.', def: 'Very attentive to and concerned about accuracy and detail.' },
  feasible: { pos: 'adj.', def: 'Possible and practical to do easily or conveniently.' },
  fervent: { pos: 'adj.', def: 'Having or displaying a passionate intensity.' },
  fidelity: { pos: 'n.', def: 'Faithfulness to a source or the degree of exactness with which something is reproduced.' },
  fledgling: { pos: 'adj.', def: 'New, immature, or inexperienced.' },
  fortuitous: { pos: 'adj.', def: 'Happening by chance rather than design, often luckily.' },
  frivolous: { pos: 'adj.', def: 'Not having any serious purpose or value.' },
  furtive: { pos: 'adj.', def: 'Attempting to avoid notice or attention, typically because of guilt.' },
  garrulous: { pos: 'adj.', def: 'Excessively talkative, especially on trivial matters.' },
  germane: { pos: 'adj.', def: 'Relevant to a subject under consideration.' },
  gradient: { pos: 'n.', def: 'A vector of partial derivatives indicating the direction of steepest ascent.' },
  gregarious: { pos: 'adj.', def: 'Fond of company; sociable.' },
  guile: { pos: 'n.', def: 'Sly or cunning intelligence.' },
  harbinger: { pos: 'n.', def: 'A person or thing that announces or signals the approach of another.' },
  hegemony: { pos: 'n.', def: 'Leadership or dominance, especially by one group or state over others.' },
  heuristic: { pos: 'n.', def: 'A practical rule-of-thumb approach for solving problems faster than exact methods.' },
  hierarchy: { pos: 'n.', def: 'A system in which items are ranked above one another by authority or level.' },
  homogeneous: { pos: 'adj.', def: 'Of the same kind; uniform throughout.' },
  hyperbole: { pos: 'n.', def: 'Exaggerated statements not meant to be taken literally.' },
  hypothesis: { pos: 'n.', def: 'A testable proposition proposed as a basis for further investigation.' },
  iconoclast: { pos: 'n.', def: 'A person who attacks or criticizes cherished beliefs or institutions.' },
  idempotent: { pos: 'adj.', def: 'Denoting an operation whose repeated application yields the same result as once.' },
  idiosyncratic: { pos: 'adj.', def: 'Peculiar or distinctive to an individual.' },
  ignominious: { pos: 'adj.', def: 'Deserving or causing public disgrace or shame.' },
  immutable: { pos: 'adj.', def: 'Unchanging over time or unable to be modified after creation.' },
  impasse: { pos: 'n.', def: 'A situation in which no progress is possible; a deadlock.' },
  impervious: { pos: 'adj.', def: 'Unable to be affected by or penetrated.' },
  implicit: { pos: 'adj.', def: 'Implied though not plainly expressed.' },
  impugn: { pos: 'v.', def: 'To dispute the truth, validity, or honesty of a statement or motive.' },
  inchoate: { pos: 'adj.', def: 'Just begun and not fully formed or developed.' },
  incongruous: { pos: 'adj.', def: 'Not in harmony or keeping with the surroundings or context.' },
  indefatigable: { pos: 'adj.', def: 'Persisting tirelessly.' },
  induce: { pos: 'v.', def: 'To bring about or infer general rules from particular observations.' },
  ineffable: { pos: 'adj.', def: 'Too great or extreme to be expressed in words.' },
  inexorable: { pos: 'adj.', def: 'Impossible to stop or prevent; relentless.' },
  inference: { pos: 'n.', def: 'A conclusion reached on the basis of evidence, models, and reasoning.' },
  ingenuous: { pos: 'adj.', def: 'Innocent and unsuspecting; candid.' },
  inherent: { pos: 'adj.', def: 'Existing as a permanent, essential, or characteristic attribute.' },
  inimical: { pos: 'adj.', def: 'Tending to obstruct or harm; hostile.' },
  inscrutable: { pos: 'adj.', def: 'Impossible to understand or interpret.' },
  insidious: { pos: 'adj.', def: 'Proceeding subtly and gradually, yet with harmful effects.' },
  intractable: { pos: 'adj.', def: 'Hard to control, solve, or deal with computationally.' },
  intrepid: { pos: 'adj.', def: 'Fearless and adventurous.' },
  intrinsic: { pos: 'adj.', def: 'Belonging naturally; essential.' },
  inure: { pos: 'v.', def: 'To accustom someone to something unpleasant.' },
  invariant: { pos: 'n.', def: 'A property that remains unchanged under specified transformations.' },
  irascible: { pos: 'adj.', def: 'Having or showing a tendency to be easily angered.' },
  irreconcilable: { pos: 'adj.', def: 'Representing findings or points of view so different they cannot agree.' },
  juxtapose: { pos: 'v.', def: 'To place or deal with close together for contrasting effect.' },
  laconic: { pos: 'adj.', def: 'Using very few words; terse.' },
  latent: { pos: 'adj.', def: 'Existing but not yet developed, manifest, or directly observable.' },
  legerdemain: { pos: 'n.', def: 'Skillful use of deception; sleight of hand.' },
  lethargic: { pos: 'adj.', def: 'Affected by sluggishness and lack of energy.' },
  likelihood: { pos: 'n.', def: 'The plausibility of observing data given specific model parameters.' },
  loquacious: { pos: 'adj.', def: 'Tending to talk a great deal.' },
  lucid: { pos: 'adj.', def: 'Expressed clearly; easy to understand.' },
  magnanimous: { pos: 'adj.', def: 'Generous or forgiving, especially toward a rival.' },
  malevolent: { pos: 'adj.', def: 'Having or showing a wish to do evil to others.' },
  manifold: { pos: 'n.', def: 'A space that locally resembles Euclidean space; also, many and varied.' },
  mitigate: { pos: 'v.', def: 'To make less severe, serious, or painful.' },
  mollify: { pos: 'v.', def: 'To appease the anger or anxiety of someone.' },
  monotonic: { pos: 'adj.', def: 'Consistently increasing or decreasing without reversing direction.' },
  morose: { pos: 'adj.', def: 'Sullen and ill-tempered.' },
  mundane: { pos: 'adj.', def: 'Lacking interest or excitement; ordinary.' },
  nascent: { pos: 'adj.', def: 'Just coming into existence and beginning to display potential.' },
  nefarious: { pos: 'adj.', def: 'Wicked, villainous, or criminal.' },
  nonce: { pos: 'n.', def: 'An arbitrary value used only once in a cryptographic protocol to prevent replay.' },
  normative: { pos: 'adj.', def: 'Establishing, relating to, or deriving from a standard or norm.' },
  obfuscate: { pos: 'v.', def: 'To render obscure, unclear, or unintelligible.' },
  obsequious: { pos: 'adj.', def: 'Obedient or attentive to an excessive or servile degree.' },
  obviate: { pos: 'v.', def: 'To remove a need or difficulty; to prevent.' },
  opaque: { pos: 'adj.', def: 'Not able to be seen through; hard to understand or inspect.' },
  orthogonal: { pos: 'adj.', def: 'At right angles; statistically or conceptually independent.' },
  ostensible: { pos: 'adj.', def: 'Stated or appearing to be true, though not necessarily so.' },
  overfitting: { pos: 'n.', def: 'Modeling random training noise so closely that generalization degrades.' },
  palliate: { pos: 'v.', def: 'To make a problem or symptom less severe without removing its cause.' },
  panacea: { pos: 'n.', def: 'A solution or remedy for all difficulties or diseases.' },
  paradigm: { pos: 'n.', def: 'A typical example, framework, or pattern of something.' },
  paradox: { pos: 'n.', def: 'A seemingly contradictory statement that may nonetheless reveal truth.' },
  parsimonious: { pos: 'adj.', def: 'Favoring the simplest model or explanation with fewest assumptions.' },
  partisan: { pos: 'adj.', def: 'Strongly supporting a party, cause, or person without objectivity.' },
  pedantic: { pos: 'adj.', def: 'Excessively concerned with minor details or rules.' },
  penchant: { pos: 'n.', def: 'A strong or habitual liking for something.' },
  pernicious: { pos: 'adj.', def: 'Having a harmful effect, especially in a gradual or subtle way.' },
  perspicacious: { pos: 'adj.', def: 'Having a ready insight into and understanding of things.' },
  pertinent: { pos: 'adj.', def: 'Relevant or applicable to a particular matter.' },
  phlegmatic: { pos: 'adj.', def: 'Having an unemotional and stolidly calm disposition.' },
  placate: { pos: 'v.', def: 'To make someone less angry or hostile.' },
  plausible: { pos: 'adj.', def: 'Seeming reasonable or probable.' },
  polemic: { pos: 'n.', def: 'A strong verbal or written attack on a belief or opinion.' },
  posterior: { pos: 'n.', def: 'In Bayesian statistics, the updated probability after observing evidence.' },
  pragmatic: { pos: 'adj.', def: 'Dealing with things sensibly and realistically based on practical considerations.' },
  precarious: { pos: 'adj.', def: 'Not securely held or in position; dangerously uncertain.' },
  preclude: { pos: 'v.', def: 'To prevent from happening; to make impossible.' },
  predilection: { pos: 'n.', def: 'A preference or special liking for something.' },
  prescient: { pos: 'adj.', def: 'Having or showing knowledge of events before they take place.' },
  probabilistic: { pos: 'adj.', def: 'Based on or governed by probability and random variation.' },
  proclivity: { pos: 'n.', def: 'A tendency to choose or do something regularly.' },
  profligate: { pos: 'adj.', def: 'Recklessly extravagant or wasteful.' },
  proliferation: { pos: 'n.', def: 'Rapid increase or spread in numbers.' },
  propensity: { pos: 'n.', def: 'An inclination or natural tendency to behave in a particular way.' },
  provenance: { pos: 'n.', def: 'The origin, custody history, or traceable lineage of data or an artifact.' },
  prudent: { pos: 'adj.', def: 'Acting with or showing care and thought for the future.' },
  puissant: { pos: 'adj.', def: 'Having great power or influence.' },
  quandary: { pos: 'n.', def: 'A state of perplexity or uncertainty over what to do.' },
  quiescent: { pos: 'adj.', def: 'In a state or period of inactivity or dormancy.' },
  recalcitrant: { pos: 'adj.', def: 'Having an obstinately uncooperative attitude toward authority or control.' },
  recondite: { pos: 'adj.', def: 'Little known; abstruse.' },
  refute: { pos: 'v.', def: 'To prove a statement or theory to be wrong or false.' },
  regression: { pos: 'n.', def: 'A statistical method modeling the relationship between dependent and independent variables.' },
  relegate: { pos: 'v.', def: 'To consign or dismiss to an inferior rank or position.' },
  remonstrate: { pos: 'v.', def: 'To make a forcefully reproachful protest.' },
  reproach: { pos: 'v.', def: 'To express disapproval or disappointment.' },
  repudiate: { pos: 'v.', def: 'To refuse to accept or be associated with; to reject.' },
  resilient: { pos: 'adj.', def: 'Able to withstand or recover quickly from difficult conditions or faults.' },
  reticent: { pos: 'adj.', def: 'Not revealing thoughts or feelings readily.' },
  reverberate: { pos: 'v.', def: 'To be repeated several times as an echo; to have continuing effects.' },
  rigorous: { pos: 'adj.', def: 'Extremely thorough, exhaustive, or accurate.' },
  robust: { pos: 'adj.', def: 'Strong and resistant to outliers, failures, or adversarial perturbations.' },
  salient: { pos: 'adj.', def: 'Most noticeable, prominent, or important.' },
  sanctuary: { pos: 'n.', def: 'A place of refuge, safety, or protected calm.' },
  sanguine: { pos: 'adj.', def: 'Optimistic or positive, especially in a difficult situation.' },
  scrupulous: { pos: 'adj.', def: 'Diligent, thorough, and extremely attentive to details and ethics.' },
  semantics: { pos: 'n.', def: 'The meaning of words, symbols, or program constructs.' },
  sentinel: { pos: 'n.', def: 'A guard or monitoring check watching for anomalies or threats.' },
  serendipity: { pos: 'n.', def: 'The occurrence of finding valuable things by chance.' },
  simulate: { pos: 'v.', def: 'To imitate the operation of a real-world process or system over time.' },
  solipsism: { pos: 'n.', def: 'The view that only one’s own mind is sure to exist.' },
  sophistry: { pos: 'n.', def: 'The use of fallacious arguments, especially with intent to deceive.' },
  specious: { pos: 'adj.', def: 'Superficially plausible, but actually wrong.' },
  spurious: { pos: 'adj.', def: 'False or not truly related, despite apparent correlation.' },
  staid: { pos: 'adj.', def: 'Sedate, respectable, and unadventurous.' },
  stochastic: { pos: 'adj.', def: 'Randomly determined; having a probability distribution analyzed statistically.' },
  stoic: { pos: 'adj.', def: 'Enduring pain or hardship without showing feelings or complaining.' },
  stratify: { pos: 'v.', def: 'To arrange or divide data or society into distinct layers or strata.' },
  stringent: { pos: 'adj.', def: 'Strict, precise, and exacting.' },
  subterfuge: { pos: 'n.', def: 'Deceit used in order to achieve one’s goal.' },
  superfluous: { pos: 'adj.', def: 'Unnecessary, especially through being more than enough.' },
  surreptitious: { pos: 'adj.', def: 'Kept secret, especially because it would not be approved of.' },
  sycophant: { pos: 'n.', def: 'A person who acts obsequiously toward someone important to gain advantage.' },
  synthesis: { pos: 'n.', def: 'The combination of components or ideas to form a coherent whole.' },
  tacit: { pos: 'adj.', def: 'Understood or implied without being stated explicitly.' },
  taciturn: { pos: 'adj.', def: 'Reserved or uncommunicative in speech.' },
  tautology: { pos: 'n.', def: 'A statement that is true by necessity or repeats the same meaning.' },
  telemetry: { pos: 'n.', def: 'Automated collection and measurement of operational metrics.' },
  tenacious: { pos: 'adj.', def: 'Tending to keep a firm hold; persistent and determined.' },
  terse: { pos: 'adj.', def: 'Sparing in the use of words; abrupt and concise.' },
  topology: { pos: 'n.', def: 'The study of geometric properties preserved under continuous deformation; network layout.' },
  transient: { pos: 'adj.', def: 'Lasting only for a short time; impermanent.' },
  trenchant: { pos: 'adj.', def: 'Vigorous or incisive in expression or style.' },
  ubiquitous: { pos: 'adj.', def: 'Present, appearing, or found everywhere.' },
  umbrage: { pos: 'n.', def: 'Offense or annoyance.' },
  unilateral: { pos: 'adj.', def: 'Performed by or affecting only one side or party.' },
  untenable: { pos: 'adj.', def: 'Not able to be maintained or defended against attack or objection.' },
  vacillate: { pos: 'v.', def: 'To alternate or waver between different opinions or actions.' },
  variance: { pos: 'n.', def: 'The expectation of the squared deviation from a random variable’s mean.' },
  vector: { pos: 'n.', def: 'An ordered array of numeric components; also an attack delivery path.' },
  venerate: { pos: 'v.', def: 'To regard with great respect or reverence.' },
  verisimilitude: { pos: 'n.', def: 'The appearance of being true or real.' },
  vex: { pos: 'v.', def: 'To make someone feel annoyed, frustrated, or worried.' },
  vicarious: { pos: 'adj.', def: 'Experienced in the imagination through the feelings or actions of another.' },
  vigilant: { pos: 'adj.', def: 'Keeping careful watch for possible danger or difficulties.' },
  vindicate: { pos: 'v.', def: 'To clear someone of blame or suspicion.' },
  virulent: { pos: 'adj.', def: 'Extremely severe, harmful, or bitterly hostile.' },
  volatile: { pos: 'adj.', def: 'Liable to change rapidly and unpredictably; cleared on power loss.' },
  voracious: { pos: 'adj.', def: 'Wanting or devouring great quantities of food or knowledge.' },
  vulnerability: { pos: 'n.', def: 'A weakness in a system or process that can be exploited by a threat.' },
  zealous: { pos: 'adj.', def: 'Having or showing great energy or enthusiasm for a cause.' },
  zenith: { pos: 'n.', def: 'The time or point at which something is most powerful or successful.' },
}

export function normalizeWord(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .replace(/'s$/i, '')
    .replace(/\s+/g, ' ')
}

export function generateLemmaCandidates(normalized: string): string[] {
  const candidates: string[] = []
  const seen = new Set<string>()
  const push = (w: string) => {
    if (w.length >= 2 && !seen.has(w)) {
      seen.add(w)
      candidates.push(w)
    }
  }

  push(normalized)

  if (normalized.endsWith('ies') && normalized.length > 4) {
    push(`${normalized.slice(0, -3)}y`)
  }
  if (normalized.endsWith('ied') && normalized.length > 4) {
    push(`${normalized.slice(0, -3)}y`)
  }
  if (normalized.endsWith('es') && normalized.length > 3) {
    push(normalized.slice(0, -2))
    push(normalized.slice(0, -1))
  }
  if (normalized.endsWith('s') && normalized.length > 3 && !normalized.endsWith('ss')) {
    push(normalized.slice(0, -1))
  }
  if (normalized.endsWith('ed') && normalized.length > 4) {
    const stem = normalized.slice(0, -2)
    push(stem)
    push(`${stem}e`)
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1))
    }
  }
  if (normalized.endsWith('ing') && normalized.length > 5) {
    const stem = normalized.slice(0, -3)
    push(stem)
    push(`${stem}e`)
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1))
    }
  }
  if (normalized.endsWith('ly') && normalized.length > 4) {
    push(normalized.slice(0, -2))
  }
  if (normalized.endsWith('ily') && normalized.length > 5) {
    push(`${normalized.slice(0, -3)}y`)
  }
  if (normalized.endsWith('ment') && normalized.length > 6) {
    push(normalized.slice(0, -4))
  }
  if (normalized.endsWith('ness') && normalized.length > 6) {
    push(normalized.slice(0, -4))
  }
  if (normalized.endsWith('ier') && normalized.length > 5) {
    push(`${normalized.slice(0, -3)}y`)
  }
  if (normalized.endsWith('iest') && normalized.length > 6) {
    push(`${normalized.slice(0, -4)}y`)
  }
  if (normalized.endsWith('er') && normalized.length > 4) {
    const stem = normalized.slice(0, -2)
    push(stem)
    push(`${stem}e`)
  }
  if (normalized.endsWith('est') && normalized.length > 5) {
    const stem = normalized.slice(0, -3)
    push(stem)
    push(`${stem}e`)
  }

  return candidates
}

export function getShardPrefix(rawWord: string): string {
  const lower = rawWord.trim().toLowerCase()
  const match = lower.match(/^([a-z]{2})/)
  return match ? match[1] : '_'
}

let manifestPromise: Promise<DictionaryManifest | null> | null = null
const shardLruCache = new Map<string, Record<string, CompactShardEntry>>()
const shardInFlight = new Map<
  string,
  Promise<Record<string, CompactShardEntry> | null>
>()

/**
 * Clears in-memory manifest, LRU shard cache, and in-flight maps (used in tests
 * or after updating local dictionary shards).
 */
export function clearDictionaryRuntimeCache(): void {
  manifestPromise = null
  shardLruCache.clear()
  shardInFlight.clear()
}

function getLruShard(
  prefix: string,
): Record<string, CompactShardEntry> | undefined {
  const existing = shardLruCache.get(prefix)
  if (!existing) return undefined
  // Refresh recency in Map insertion order.
  shardLruCache.delete(prefix)
  shardLruCache.set(prefix, existing)
  return existing
}

function setLruShard(
  prefix: string,
  data: Record<string, CompactShardEntry>,
): void {
  if (shardLruCache.has(prefix)) {
    shardLruCache.delete(prefix)
  }
  shardLruCache.set(prefix, data)
  while (shardLruCache.size > MAX_SHARD_CACHE_SIZE) {
    const oldestKey = shardLruCache.keys().next().value
    if (oldestKey === undefined) break
    shardLruCache.delete(oldestKey)
  }
}

export function getDictionaryManifest(): Promise<DictionaryManifest | null> {
  if (manifestPromise) return manifestPromise
  manifestPromise = (async () => {
    try {
      const response = await fetch('/dict/manifest.json')
      if (!response.ok) return null
      const json: unknown = await response.json()
      if (!json || typeof json !== 'object' || Array.isArray(json)) {
        return null
      }
      const rec = json as Partial<DictionaryManifest>
      if (
        !rec.shards ||
        typeof rec.shards !== 'object' ||
        typeof rec.totalWords !== 'number'
      ) {
        return null
      }
      return {
        version: typeof rec.version === 'number' ? rec.version : 1,
        generatedAt:
          typeof rec.generatedAt === 'string' ? rec.generatedAt : '',
        source:
          typeof rec.source === 'string'
            ? sanitizeText(rec.source)
            : 'English Wiktionary via Kaikki.org',
        license:
          typeof rec.license === 'string'
            ? sanitizeText(rec.license)
            : 'CC-BY-SA 4.0 / GFDL',
        totalWords: rec.totalWords,
        totalRedirects:
          typeof rec.totalRedirects === 'number' ? rec.totalRedirects : 0,
        totalBytes: typeof rec.totalBytes === 'number' ? rec.totalBytes : 0,
        shards: rec.shards,
      }
    } catch {
      return null
    }
  })()
  return manifestPromise
}

async function loadDictionaryShard(
  prefix: string,
): Promise<Record<string, CompactShardEntry> | null> {
  const cached = getLruShard(prefix)
  if (cached) return cached

  const pending = shardInFlight.get(prefix)
  if (pending) return pending

  const promise = (async () => {
    try {
      const manifest = await getDictionaryManifest()
      if (!manifest || !(prefix in manifest.shards)) {
        return null
      }
      const response = await fetch(`/dict/${prefix}.bin`)
      if (!response.ok) return null
      const buffer = new Uint8Array(await response.arrayBuffer())
      const decompressed = gunzipSync(buffer)
      const parsed = JSON.parse(strFromU8(decompressed)) as CompactShardPayload
      if (!parsed || typeof parsed.w !== 'object' || !parsed.w) {
        return null
      }
      setLruShard(prefix, parsed.w)
      return parsed.w
    } catch {
      return null
    } finally {
      shardInFlight.delete(prefix)
    }
  })()

  shardInFlight.set(prefix, promise)
  return promise
}

function sanitizeSenses(
  rawSenses: Array<[string, string]> | undefined,
): DictionarySense[] {
  if (!Array.isArray(rawSenses)) return []
  const senses: DictionarySense[] = []
  for (const pair of rawSenses) {
    if (!Array.isArray(pair) || pair.length < 2) continue
    const def = sanitizeText(String(pair[1] ?? '')).trim()
    if (!def) continue
    const pos = sanitizeText(String(pair[0] ?? '')).trim()
    senses.push({ partOfSpeech: pos, definition: def })
  }
  return senses
}

async function resolveWiktionaryEntry(
  candidate: string,
  originalWord: string,
): Promise<RichDictionaryLookup | null> {
  let currentWord = candidate
  let inflectionNote: string | undefined
  const visited = new Set<string>()

  for (let depth = 0; depth <= MAX_REDIRECT_DEPTH; depth += 1) {
    if (visited.has(currentWord)) return null
    visited.add(currentWord)

    const prefix = getShardPrefix(currentWord)
    const shard = await loadDictionaryShard(prefix)
    if (!shard) return null

    const entry = shard[currentWord]
    if (!entry) return null

    const senses = sanitizeSenses(entry.d)
    const ipa =
      typeof entry.p === 'string' && entry.p.trim()
        ? sanitizeText(entry.p).trim()
        : undefined

    if (senses.length > 0) {
      return {
        word: originalWord,
        matchedWord: currentWord,
        ipa,
        senses,
        inflectionNote:
          inflectionNote ??
          (entry.r?.[1] ? sanitizeText(entry.r[1]).trim() : undefined),
        source: 'wiktionary',
      }
    }

    if (
      Array.isArray(entry.r) &&
      typeof entry.r[0] === 'string' &&
      depth < MAX_REDIRECT_DEPTH
    ) {
      const target = normalizeWord(entry.r[0])
      if (!target || visited.has(target)) return null
      inflectionNote ??= entry.r[1] ? sanitizeText(entry.r[1]).trim() : undefined
      currentWord = target
      continue
    }

    return null
  }

  return null
}

/**
 * Full async offline lookup prioritizing:
 * 1. User-imported custom JSON dictionary pack.
 * 2. Sharded English Wiktionary (/dict/<prefix>.bin) with IPA, multiple senses,
 *    multi-word idioms, and loop-safe inflection redirects.
 * 3. Built-in 200+ term starter dictionary fallback.
 */
export async function lookupOfflineWordAsync(
  rawQuery: string,
  customDictionary?: CustomDictionaryMap | null,
): Promise<RichDictionaryLookup | null> {
  const normalized = normalizeWord(rawQuery)
  if (!normalized) return null

  const candidates = generateLemmaCandidates(normalized)
  const effectiveCustom: CustomDictionaryMap | null =
    customDictionary !== undefined
      ? customDictionary
      : await loadCustomDictionary().catch((): CustomDictionaryMap => ({}))

  // 1. Custom user JSON dictionary pack
  for (const candidate of candidates) {
    const hit = effectiveCustom?.[candidate]
    if (hit) {
      return {
        word: normalized,
        matchedWord: candidate,
        senses: [{ partOfSpeech: hit.pos, definition: hit.def }],
        inflectionNote:
          candidate !== normalized ? `from “${candidate}”` : undefined,
        source: 'custom',
      }
    }
  }

  // 2. Sharded Wiktionary dictionary (/dict/)
  const manifest = await getDictionaryManifest()
  if (manifest) {
    for (const candidate of candidates) {
      const prefix = getShardPrefix(candidate)
      if (!(prefix in manifest.shards)) continue
      const hit = await resolveWiktionaryEntry(candidate, normalized)
      if (hit) return hit
    }
  }

  // 3. Built-in starter dictionary fallback
  for (const candidate of candidates) {
    const hit = BUILTIN_DICTIONARY[candidate]
    if (hit) {
      return {
        word: normalized,
        matchedWord: candidate,
        senses: [{ partOfSpeech: hit.pos, definition: hit.def }],
        inflectionNote:
          candidate !== normalized ? `from “${candidate}”` : undefined,
        source: 'starter',
      }
    }
  }

  return null
}

/**
 * Reports availability and Cache Storage progress for the sharded offline
 * Wiktionary dictionary. Safely degrades when Cache API is unavailable.
 */
export async function getDictionaryOfflineStatus(): Promise<DictionaryOfflineStatus> {
  const manifest = await getDictionaryManifest()
  if (!manifest) {
    return {
      available: false,
      totalWords: 0,
      totalShards: 0,
      cachedShards: 0,
      totalBytes: 0,
      isFullyCached: false,
      source: 'English Wiktionary via Kaikki.org',
      license: 'CC-BY-SA 4.0 / GFDL',
    }
  }

  const shardNames = Object.keys(manifest.shards)
  let cachedShards = 0

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(DICT_CACHE_NAME)
      const keys = await cache.keys()
      const cachedPaths = new Set(
        keys.map((request) => {
          try {
            return new URL(request.url).pathname
          } catch {
            return request.url
          }
        }),
      )
      for (const prefix of shardNames) {
        if (cachedPaths.has(`/dict/${prefix}.bin`)) {
          cachedShards += 1
        }
      }
    } catch {
      cachedShards = 0
    }
  }

  const totalShards = shardNames.length
  return {
    available: totalShards > 0,
    totalWords: manifest.totalWords,
    totalShards,
    cachedShards,
    totalBytes: manifest.totalBytes,
    isFullyCached: totalShards > 0 && cachedShards >= totalShards,
    source: manifest.source,
    license: manifest.license,
  }
}

/**
 * Downloads all uncached dictionary shards into Cache Storage (`sanctum-dict-assets`)
 * in controlled batches of 6 concurrent requests with AbortSignal cancellation.
 */
export async function preloadFullOfflineDictionary(
  onProgress?: (progress: DictionaryPreloadProgress) => void,
  signal?: AbortSignal,
): Promise<{ cachedShards: number; totalShards: number }> {
  const manifest = await getDictionaryManifest()
  if (!manifest) {
    throw new Error(
      'Offline Wiktionary shards are not deployed yet. Run npm run build:dict first.',
    )
  }

  const prefixes = Object.keys(manifest.shards).sort()
  const totalShards = prefixes.length
  const totalBytes = manifest.totalBytes
  const hasCaches = typeof caches !== 'undefined'
  const cache = hasCaches ? await caches.open(DICT_CACHE_NAME) : null

  const alreadyCached = new Set<string>()
  let loadedBytes = 0
  if (cache) {
    const keys = await cache.keys()
    const cachedPaths = new Set(
      keys.map((req) => {
        try {
          return new URL(req.url).pathname
        } catch {
          return req.url
        }
      }),
    )
    for (const prefix of prefixes) {
      if (cachedPaths.has(`/dict/${prefix}.bin`)) {
        alreadyCached.add(prefix)
        loadedBytes += manifest.shards[prefix].bytes
      }
    }
  }

  let loadedShards = alreadyCached.size
  onProgress?.({ loadedShards, totalShards, loadedBytes, totalBytes })

  const pending = prefixes.filter((prefix) => !alreadyCached.has(prefix))
  for (let i = 0; i < pending.length; i += PRELOAD_BATCH_SIZE) {
    if (signal?.aborted) {
      throw new DOMException('Dictionary download cancelled.', 'AbortError')
    }
    const batch = pending.slice(i, i + PRELOAD_BATCH_SIZE)
    await Promise.all(
      batch.map(async (prefix) => {
        const url = `/dict/${prefix}.bin`
        const response = await fetch(url, { signal })
        if (!response.ok) {
          throw new Error(`Failed to fetch dictionary shard ${prefix}.bin (HTTP ${response.status}).`)
        }
        if (cache) {
          await cache.put(url, response.clone())
        }
        loadedShards += 1
        loadedBytes += manifest.shards[prefix].bytes
        onProgress?.({ loadedShards, totalShards, loadedBytes, totalBytes })
      }),
    )
  }

  return { cachedShards: loadedShards, totalShards }
}

/**
 * Pure offline dictionary lookup with optional custom local JSON dictionary
 * priority and lightweight suffix lemmatization. Returns null if not found.
 */
export function lookupOfflineDefinition(
  rawWord: string,
  customDictionary?: CustomDictionaryMap | null,
): DictionaryLookupResult | null {
  const normalized = normalizeWord(rawWord)
  if (!normalized) return null

  const candidates = generateLemmaCandidates(normalized)
  if (customDictionary) {
    for (const candidate of candidates) {
      const hit = customDictionary[candidate]
      if (hit) {
        return {
          word: normalized,
          lemma: candidate,
          partOfSpeech: hit.pos,
          definition: hit.def,
          source: 'custom',
        }
      }
    }
  }

  for (const candidate of candidates) {
    const hit = BUILTIN_DICTIONARY[candidate]
    if (hit) {
      return {
        word: normalized,
        lemma: candidate,
        partOfSpeech: hit.pos,
        definition: hit.def,
        source: 'builtin',
      }
    }
  }

  return null
}

export async function loadCustomDictionary(): Promise<CustomDictionaryMap> {
  const saved = await getSetting<CustomDictionaryMap>(CUSTOM_DICT_SETTINGS_KEY)
  if (!saved || typeof saved !== 'object') return {}
  return saved
}

export async function getCustomDictionaryCount(): Promise<number> {
  const dict = await loadCustomDictionary()
  return Object.keys(dict).length
}

export async function clearCustomDictionary(): Promise<void> {
  await setSetting(CUSTOM_DICT_SETTINGS_KEY, {})
}

/**
 * Validates, sanitizes (via DOMPurify), and stores a user-imported local JSON
 * dictionary pack: Record<string, string | { pos?: string; def: string }>.
 */
export async function importLocalDictionary(file: File): Promise<number> {
  const rawText = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new Error('Dictionary file is not valid JSON.')
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(
      'Dictionary JSON must be an object mapping words to definitions.',
    )
  }

  const sanitized: CustomDictionaryMap = {}
  const entries = Object.entries(parsed as Record<string, unknown>)
  for (let i = 0; i < entries.length && i < MAX_CUSTOM_DICT_ENTRIES; i += 1) {
    const [rawKey, rawVal] = entries[i]
    const key = normalizeWord(sanitizeText(rawKey))
    if (!key) continue

    if (typeof rawVal === 'string') {
      const def = sanitizeText(rawVal).trim()
      if (def) sanitized[key] = { pos: '', def }
    } else if (rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)) {
      const rec = rawVal as Record<string, unknown>
      const def =
        typeof rec.def === 'string'
          ? sanitizeText(rec.def).trim()
          : typeof rec.definition === 'string'
            ? sanitizeText(rec.definition).trim()
            : ''
      const pos =
        typeof rec.pos === 'string'
          ? sanitizeText(rec.pos).trim()
          : typeof rec.partOfSpeech === 'string'
            ? sanitizeText(rec.partOfSpeech).trim()
            : ''
      if (def) sanitized[key] = { pos, def }
    }
  }

  const count = Object.keys(sanitized).length
  if (count === 0) {
    throw new Error('No valid word definitions found in dictionary JSON.')
  }

  await setSetting(CUSTOM_DICT_SETTINGS_KEY, sanitized)
  return count
}

export function getBuiltinDictionaryCount(): number {
  return Object.keys(BUILTIN_DICTIONARY).length
}
