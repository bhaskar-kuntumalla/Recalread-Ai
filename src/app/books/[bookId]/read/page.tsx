import { Suspense } from "react";
import PdfReaderWorkspace from "@/components/reader/PdfReaderWorkspace";

export default function BookReaderRoutePage({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ page?: string; conv?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[var(--background)] text-xs text-[var(--muted)]">
          Loading PDF Reader...
        </div>
      }
    >
      <ReaderLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ReaderLoader({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ page?: string; conv?: string }>;
}) {
  const { bookId } = await params;
  const sp = await searchParams;
  const rawPage = sp.page?.trim();
  const parsedPage = rawPage && /^\d+$/.test(rawPage) ? Number.parseInt(rawPage, 10) : null;
  const initialPageParam =
    parsedPage !== null && Number.isSafeInteger(parsedPage) && parsedPage >= 1
      ? parsedPage
      : null;
  return (
    <PdfReaderWorkspace
      bookId={bookId}
      initialPageParam={initialPageParam}
      initialConvParam={sp.conv || null}
    />
  );
}
