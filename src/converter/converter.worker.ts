import { buildEpub3 } from './epubPackager'
import { analyzePdfLayout } from './pdfLayoutAnalyzer'
import type { ConverterWorkerRequest, ConverterWorkerResponse } from './types'

self.addEventListener('message', (event: MessageEvent<ConverterWorkerRequest>) => {
  const payload = event.data
  if (!payload || payload.type !== 'convert-pdf') return

  try {
    const analyzingMsg: ConverterWorkerResponse = {
      type: 'progress',
      progress: {
        stage: 'analyzing',
        current: payload.pages.length,
        total: payload.pages.length,
        message: 'Analyzing PDF layout & reading order…',
      },
    }
    self.postMessage(analyzingMsg)

    const { chapters, stats } = analyzePdfLayout(
      payload.pages,
      payload.outline,
      payload.options,
    )

    const packagingMsg: ConverterWorkerResponse = {
      type: 'progress',
      progress: {
        stage: 'packaging',
        current: chapters.length,
        total: chapters.length,
        message: 'Packaging EPUB 3 archive…',
      },
    }
    self.postMessage(packagingMsg)

    const result = buildEpub3({
      title: payload.title,
      author: payload.author,
      chapters,
    })

    const copy = new Uint8Array(result.bytes.byteLength)
    copy.set(result.bytes)
    const completeMsg: ConverterWorkerResponse = {
      type: 'complete',
      result,
      stats,
      buffer: copy.buffer,
    }
    self.postMessage(completeMsg, { transfer: [copy.buffer] })
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'PDF layout conversion failed.'
    const errMsg: ConverterWorkerResponse = {
      type: 'error',
      message,
    }
    self.postMessage(errMsg)
  }
})
