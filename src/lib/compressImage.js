// Resizes and re-encodes an image client-side before it's uploaded, so a
// multi-megabyte phone-camera photo doesn't get stored (and re-downloaded by
// every guest/visitor) at full resolution. Caps the longer edge at
// maxDimension and re-encodes as JPEG. Falls back to the original file
// untouched if decoding fails (e.g. a format the browser can't preview) or
// compression didn't actually shrink it, so a photo never fails to upload
// because of this step.
export function compressImage(file, { maxDimension = 1920, quality = 0.82 } = {}) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      let { width, height } = img
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width)
          width = maxDimension
        } else {
          width = Math.round((width * maxDimension) / height)
          height = maxDimension
        }
      }
      const canvas = document.createElement("canvas")
      canvas.width = width
      canvas.height = height
      canvas.getContext("2d").drawImage(img, 0, 0, width, height)
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file)
          } else {
            resolve(new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }))
          }
        },
        "image/jpeg",
        quality
      )
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(file)
    }
    img.src = objectUrl
  })
}
