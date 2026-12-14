/**
 * Төслийн ZIP архивыг хөтчийн preview iframe болон PWA Service Worker-ийг
 * алгасан найдвартай Blob таталтаар хэрэглэгчийн төхөөрөмжид хадгална.
 */
export async function downloadProjectArchive(): Promise<void> {
  const url = '/geriyn-baatar-project.zip';
  const filename = 'geriyn-baatar-project.zip';

  const response = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    credentials: 'same-origin',
  });

  if (!response.ok) {
    throw new Error('Архив файл татахад алдаа гарлаа.');
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('text/html')) {
    throw new Error('Архив файл олдсонгүй.');
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
  }
}
