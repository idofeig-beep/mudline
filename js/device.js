// device.js: what is this running on? A laptop with a touch screen is a computer: only phones and tablets count as mobile.
const N = globalThis.navigator || {}, ua = N.userAgent || '', mq = q => { try { return matchMedia(q).matches; } catch { return false; } }, T = N.maxTouchPoints || 0;
const iPhone = /iPhone|iPod/.test(ua), iPad = /iPad/.test(ua) || /Macintosh/.test(ua) && T > 1, android = /Android/.test(ua) || /Linux/.test(ua) && !/CrOS/.test(ua) && T > 0 && !mq('(any-pointer: fine)') && !mq('(any-hover: hover)'); // the last one: a phone that asks for the desktop page
const small = Math.min(globalThis.screen?.width || 9999, globalThis.screen?.height || 9999) < 600;
export const ios = iPhone || iPad, tablet = iPad || android && !/Mobile/.test(ua) && !small, phone = iPhone || android && !tablet || /Windows Phone/.test(ua) || N.userAgentData?.mobile === true && !tablet, mobile = phone || tablet;
/** pages opened inside another app (TikTok, Instagram ...) get less memory and less of the screen */
export const inApp = /BytedanceWebview|musical_ly|trill_|TikTok/i.test(ua) ? 'tiktok' : /Instagram/i.test(ua) ? 'instagram' : /FBAN|FBAV|FB_IAB/.test(ua) ? 'facebook' : /Snapchat/i.test(ua) ? 'snapchat' : /WhatsApp/i.test(ua) ? 'whatsapp' : /Twitter/i.test(ua) ? 'x' : /Discord/i.test(ua) ? 'discord' : /Line\//.test(ua) ? 'line' : '';
let frozen = false; try { const b = +localStorage.getItem('mudline.boot') || 0; frozen = b > 0 && Date.now() - b < 864e5; } catch { }
/** little memory: pictures at half the size, vehicles only when they are needed, less in stock */
export const lite = !N.webdriver && (mobile || frozen) || /[?&]lite=1/.test(globalThis.location?.search || '');
export const kind = phone ? 'phone' : tablet ? 'tablet' : T > 0 && mq('(any-pointer: coarse)') ? 'computer_touch' : 'computer';
if (mobile) { try { const h = document.hasFocus.bind(document); void h; document.hasFocus = () => !document.hidden; } catch { } } // inside other apps a page never counts as focused
