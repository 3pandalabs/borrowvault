// FormatJS ships these polyfill subpaths as runtime-only side-effect modules
// without .d.ts for every subpath; declare them so the side-effect imports in
// intl-polyfill.ts typecheck.
declare module "@formatjs/intl-getcanonicallocales/polyfill-force";
declare module "@formatjs/intl-locale/polyfill-force";
declare module "@formatjs/intl-datetimeformat/polyfill-force";
declare module "@formatjs/intl-datetimeformat/locale-data/en";
declare module "@formatjs/intl-datetimeformat/add-all-tz";
