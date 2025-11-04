import { NextResponse } from "next/server";
import { fetchAllProducts, pickProductForToday } from "@lib/shopify";
import { generateCaption, generateOverlayText } from "@lib/script";
import { renderReelFromImages } from "@lib/video";
import { createReelContainer, pollContainerStatus, publishContainer } from "@lib/instagram";
import { put } from "@vercel/blob";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // 1) Fetch products and pick today's
    const products = await fetchAllProducts(100);
    const product = pickProductForToday(products);
    if (!product) return NextResponse.json({ ok: false, error: "No products found" }, { status: 404 });

    // 2) Compose caption and overlay text
    const caption = generateCaption(product);
    const overlay = generateOverlayText(product);

    // 3) Render a short reel from first product image
    const imageUrls = product.images.map(i => i.url).filter(Boolean);
    if (imageUrls.length === 0) return NextResponse.json({ ok: false, error: "No images for product" }, { status: 400 });
    const videoPath = await renderReelFromImages({ images: imageUrls, overlayText: overlay, seconds: 7 });

    // 4) Upload video to Vercel Blob for a public URL
    const fileBuffer = await (await import("node:fs/promises")).readFile(videoPath);
    const blobName = `reels/${Date.now()}_${product.handle}.mp4`;
    const { url } = await put(blobName, fileBuffer, { access: "public", contentType: "video/mp4" });

    // 5) Instagram: create container, poll, publish
    const { containerId } = await createReelContainer({ videoUrl: url, caption });
    await pollContainerStatus(containerId);
    const publish = await publishContainer(containerId);

    return NextResponse.json({ ok: true, product: { id: product.id, handle: product.handle }, instagram: publish, blobUrl: url });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || String(err) }, { status: 500 });
  }
}
