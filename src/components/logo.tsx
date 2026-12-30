/* eslint-disable @next/next/no-img-element */
/** The institute's crest. `alt` is empty where its name is written right beside it. */
export const Crest = ({ size = 48, alt = '' }: { size?: number; alt?: string }) => <img className="crest" src={size > 80 ? '/iim-lucknow.png' : '/iim-lucknow-small.png'} alt={alt} width={size} height={Math.round(size * 357 / 400)} />;
