// Hermes ships Intl.DateTimeFormat but with NO IANA timezone data, so it can't
// render a US society's booking times in America/New_York (let alone DST-correct).
// Force the FormatJS JS implementation + full tz data so lib/format.ts can format
// in any society's zone. Pure JS → ships over-the-air (EAS Update), no native build.
// Must be imported before any Intl use — app/_layout.tsx imports this first.
import "@formatjs/intl-getcanonicallocales/polyfill-force";
import "@formatjs/intl-locale/polyfill-force";
import "@formatjs/intl-datetimeformat/polyfill-force";
import "@formatjs/intl-datetimeformat/locale-data/en";
import "@formatjs/intl-datetimeformat/add-all-tz";
