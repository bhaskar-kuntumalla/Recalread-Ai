import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ImageViewerView from "@/components/library/ImageViewerView";

export default function ImagePage({
  params,
}: {
  params: Promise<{ imageId: string }>;
}) {
  return (
    <main className="flex h-screen flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      <header className="flex h-[58px] shrink-0 items-center justify-between border-b border-[var(--border)] px-4 sm:px-7">
        <Link
          href="/library"
          className="inline-flex items-center gap-2 text-xs text-[var(--foreground)]/85 transition hover:text-[var(--foreground)]"
        >
          <ArrowLeft size={14} /> My Library
        </Link>
        <span className="text-xs text-[var(--muted)]">Image Resource</span>
      </header>
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center p-10 text-xs text-[var(--muted)]">
            Loading image...
          </div>
        }
      >
        <ImageLoader params={params} />
      </Suspense>
    </main>
  );
}

async function ImageLoader({ params }: { params: Promise<{ imageId: string }> }) {
  const { imageId } = await params;
  return <ImageViewerView imageId={imageId} />;
}
