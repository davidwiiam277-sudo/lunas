const MAX_OCR_FILE_SIZE = 1_000_000;
const SUPPORTED_OCR_TYPES = ["image/jpeg", "image/png"];

function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Gagal mengoptimalkan foto struk."));
          return;
        }

        resolve(blob);
      },
      "image/jpeg",
      quality
    );
  });
}

export async function prepareOcrImage(file: File): Promise<File> {
  if (!file.size || !file.type.startsWith("image/")) {
    throw new Error("File yang dipilih bukan gambar yang valid.");
  }

  // JPEG/PNG yang sudah memenuhi batas bisa langsung digunakan.
  if (
    SUPPORTED_OCR_TYPES.includes(file.type) &&
    file.size <= MAX_OCR_FILE_SIZE
  ) {
    return file;
  }

  let bitmap: ImageBitmap;

  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      "Foto tidak dapat diproses. Coba gunakan gambar JPG atau PNG."
    );
  }

  try {
    const maxDimension = Math.max(bitmap.width, bitmap.height);
    let scale = Math.min(1, 2400 / maxDimension);

    for (let attempt = 0; attempt < 14; attempt++) {
      const canvas = document.createElement("canvas");

      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Browser gagal memproses foto struk.");
      }

      context.fillStyle = "#FFFFFF";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const quality = Math.max(0.5, 0.9 - attempt * 0.04);
      const blob = await canvasToBlob(canvas, quality);

      if (blob.size <= MAX_OCR_FILE_SIZE) {
        return new File(
          [blob],
          `${file.name.replace(/\.[^.]+$/, "")}.jpg`,
          {
            type: "image/jpeg",
            lastModified: Date.now(),
          }
        );
      }

      scale *= 0.85;
    }

    throw new Error(
      "Ukuran foto masih terlalu besar setelah dioptimalkan. Coba gunakan foto dengan resolusi lebih rendah."
    );
  } finally {
    bitmap.close();
  }
}