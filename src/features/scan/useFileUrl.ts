import { useEffect, useState } from "react";
export function useFileUrl(file: File | null) {
  const [ready, set] = useState<{ file: File; url: string }>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const timer = setTimeout(() => set({ file, url }), 0);
    return () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return ready && file === ready.file ? ready.url : "";
}
