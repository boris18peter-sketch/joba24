import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { initMetaPixel, pixelPageView } from '@/lib/metaPixel';

/**
 * One PageView per real navigation.
 *
 * Mounted inside the router, so a route change is exactly what it reacts to:
 * the key is the path AND its query string, which means a genuine move is
 * reported while a React re-render of the same page is not. It also boots the
 * pixel module, which applies the visitor's stored consent and follows any
 * later change to it.
 */
export default function MetaPixelRouteTracker() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    initMetaPixel();
  }, []);

  useEffect(() => {
    pixelPageView(`${pathname}${search}`);
  }, [pathname, search]);

  return null;
}