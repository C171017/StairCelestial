import { SanctuaryExperience } from "@/components/sanctuary/SanctuaryExperience";
import { MOBILE_SCROLL_QUERY } from "@/lib/nativeRibbonScroll";
import { compactMaps, fullMaps } from "@/lib/stoneTextureUrls";

export default function HomePage() {
  // Start the matching marble downloads while the 3D bundle is still loading.
  return <>
    {compactMaps.map(url => <link key={url} rel="preload" href={url} as="fetch" crossOrigin="anonymous" media={MOBILE_SCROLL_QUERY} fetchPriority="low" />)}
    {fullMaps.map(url => <link key={url} rel="preload" href={url} as="fetch" crossOrigin="anonymous" media={`not all and ${MOBILE_SCROLL_QUERY}`} fetchPriority="low" />)}
    <SanctuaryExperience />
  </>;
}
