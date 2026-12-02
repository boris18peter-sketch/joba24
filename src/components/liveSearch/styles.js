/**
 * One stylesheet for the whole post-publish experience.
 *
 * Every keyframe both screens use lives here and is injected ONCE, so the two
 * screens cannot drift apart and the transition between them never has to wait
 * for a style element to be created. Only `transform` and `opacity` animate:
 * those are the two properties a WebView can run on the compositor, which is
 * what keeps the scene smooth on a weaker Android device.
 */
const CSS = `
  @keyframes lsoRingSpin     { to { transform: rotate(360deg); } }
  @keyframes lsoPulse        { 0%,100%{opacity:.14;transform:scale(1);} 50%{opacity:.26;transform:scale(1.06);} }
  @keyframes lsoBlink        { 0%,80%,100%{opacity:0;} 40%{opacity:1;} }
  @keyframes lsoWorkerPing   { 0%{transform:scale(.4);opacity:0;} 40%{transform:scale(1.4);opacity:1;} 100%{transform:scale(1);opacity:.9;} }
  @keyframes lsoFoundPop     { 0%{transform:scale(.7);opacity:0;} 70%{transform:scale(1.12);} 100%{transform:scale(1);opacity:1;} }
  @keyframes lsoLogoFloat    { 0%,100%{transform:translateY(0) scale(1);} 50%{transform:translateY(-5px) scale(1.03);} }
  @keyframes lsoGlowPulse    { 0%,100%{box-shadow:0 6px 24px rgba(251,191,36,.28);} 50%{box-shadow:0 10px 34px rgba(251,191,36,.46);} }
  @keyframes lsoOrbit1       { to { transform: rotate(360deg); } }
  @keyframes lsoOrbit2       { to { transform: rotate(-360deg); } }
  @keyframes lsoShake        { 0%,100%{transform:translate(0,0);} 20%{transform:translate(-9px,4px);} 40%{transform:translate(8px,-4px);} 60%{transform:translate(-6px,3px);} 80%{transform:translate(5px,-2px);} }
  @keyframes lsoStarTwinkle  { 0%,100%{opacity:.12;} 50%{opacity:.5;} }
  @keyframes lsoRadarSpin    { to { transform: rotate(360deg); } }
  @keyframes lsoRadarBreathe { 0%,100%{transform:scale(1);opacity:.16;} 50%{transform:scale(1.05);opacity:.28;} }
  @keyframes lsoAvatarPing   { 0%{transform:scale(.6);opacity:0;} 45%{transform:scale(1.9);opacity:.7;} 100%{transform:scale(2.6);opacity:0;} }
  @keyframes lsoSlideUp      { from{opacity:0;transform:translateY(12px);} to{opacity:1;transform:translateY(0);} }
  @keyframes lsoDotBlink     { 0%,80%,100%{opacity:0;} 40%{opacity:1;} }
`;

export function injectLiveSearchCSS() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('lso-styles')) return;
  const el = document.createElement('style');
  el.id = 'lso-styles';
  el.textContent = CSS;
  document.head.appendChild(el);
}