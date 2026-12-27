// Ridimensiona senza ritagliare né appiattire la trasparenza.
export async function leggiLogo(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error('Scegli un file PNG, JPG o WebP fino a 8 MB.')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('Immagine non leggibile. Prova con un altro file.')
  })
  try {
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d')
    if (!ctx || !bitmap.width || !bitmap.height) throw Error('Impossibile elaborare il logo.')
    for (const lato of [1024, 768, 512, 384]) {
      const scala = Math.min(1, lato / bitmap.width, lato / 2 / bitmap.height)
      canvas.width = Math.max(1, Math.round(bitmap.width * scala))
      canvas.height = Math.max(1, Math.round(bitmap.height * scala))
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      for (const tipo of ['image/png', 'image/webp']) {
        const uri = canvas.toDataURL(tipo, 0.94)
        if (uri.startsWith('data:image/') && uri.length <= 409630) return uri
      }
    }
    throw Error('Il logo è troppo grande. Prova un’immagine più piccola.')
  } finally {
    bitmap.close()
  }
}
