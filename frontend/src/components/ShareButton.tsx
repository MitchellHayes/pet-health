import { useState } from 'react'

export type ShareFile = { blob: Blob; name: string }

/**
 * Opens the phone's share sheet with a file, which is also where it can be saved. Browsers
 * without one download it. The file has to be there before the tap, because an iPhone refuses
 * to share anything after a wait.
 */
export function ShareButton({
  files,
  label,
  className = 'button secondary',
}: {
  /** Undefined until they have loaded. */
  files: ShareFile[] | undefined
  label: string
  className?: string
}) {
  const [problem, setProblem] = useState(false)

  async function share() {
    setProblem(false)
    const all = files!.map(({ blob, name }) => new File([blob], name, { type: blob.type }))
    if (!navigator.canShare?.({ files: all })) return all.forEach(download)
    try {
      await navigator.share({ files: all })
    } catch (error) {
      // Closing the sheet is a choice, not a problem.
      if ((error as Error).name !== 'AbortError') setProblem(true)
    }
  }

  return (
    <>
      <button type="button" className={className} disabled={!files} onClick={share}>
        {label}
      </button>
      {problem && (
        <p className="error" role="alert">
          Couldn't share it. Try again.
        </p>
      )}
    </>
  )
}

function download(file: File) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  // Not at once, because the browser reads it after this.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
