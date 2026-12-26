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
    <main className="flex h-screen flex-col overflow-hidden bg-[#0b0d12] text-white">
      <header className="flex h-[58px] shrink-0 items-center justify-between border-b border-white/[0.07] px-4 sm:px-7">
        <Link
          href="/library"
          className="inline-flex items-center gap-2 text-xs text-gray-300 transition hover:text-white"
        >
          <ArrowLeft size={14} /> My Library
        </Link>
        <span className="text-xs text-gray-400">Image Resource</span>
      </header>
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center p-10 text-xs text-gray-500">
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
