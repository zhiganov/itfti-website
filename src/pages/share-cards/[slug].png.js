import { readFile } from 'node:fs/promises';
import { createCardRenderer } from '../../../app/share-cards/render.mjs';
import { siteCardFor, siteCards } from '../../data/site-share-cards.mjs';

let renderer;

export function getStaticPaths() {
  return Object.keys(siteCards).map((path) => {
    const card = siteCardFor(path);
    return { params: { slug: card.slug }, props: { card } };
  });
}

export async function GET({ props }) {
  renderer ??= readFile(`${process.cwd()}/public/itfti-seal.svg`).then(createCardRenderer);
  const png = await (await renderer).render(props.card);
  return new Response(png, { headers: { 'Content-Type': 'image/png' } });
}
