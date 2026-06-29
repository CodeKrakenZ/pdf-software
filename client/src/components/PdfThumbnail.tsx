import React from 'react';

interface PdfThumbnailProps {
  src: string;
  alt?: string;
}

export default function PdfThumbnail({ src, alt = 'PDF preview' }: PdfThumbnailProps) {
  return (
    <div className="w-full h-full flex items-center justify-center bg-white dark:bg-slate-800 rounded overflow-hidden">
      <img src={src} alt={alt} className="w-full h-full object-contain" />
    </div>
  );
}
