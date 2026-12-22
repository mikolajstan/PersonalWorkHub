# GlassSearch (Liquid Glass)

The command bar's field, copied from [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass)
(MIT, see [LICENSE](LICENSE)), commit `eb79ea7`. Documentation:
<https://liquidglass.onemorethink.dev/docs/search>. It needs `@ui-sdk/core` and `@ui-sdk/react`.

The folder is left out of prettier and oxlint, so the files stay comparable with the source.

## Changed here

Each change has a comment starting `Work Hub:`.

- `engine.ts`, `dom-snapshot.ts`, `glass-layer.tsx`: `// @ts-nocheck` on top, as they expect a
  looser tsconfig than the app's.
- `glass-search.tsx`:
  - a `layer` prop, so the command bar's shortcuts can choose the layer;
  - a `rank` on an item, which overrides its score;
  - results that arrive late take the highlight to the first row, unless the user has moved it;
  - one non-null assertion for the app's tsconfig.

## The CSS

The component is styled with Tailwind classes; the app has no Tailwind. `liquid-glass.css` is
generated once from `tailwind.input.css`, in a scratch folder, so Tailwind doesn't become a
dependency. Its classes apply only inside the command bar (`[data-command-bar]`), so the app gets
no `.flex` or `.hidden` from it, and the theme's values are written into the classes, so it sets no
variables on `:root`. A class used outside the bar gets no style. From the repository's root:

```sh
from="$PWD/web/src/components/liquid-glass"
scratch="$(mktemp -d)"
cp "$from"/*.ts "$from"/*.tsx "$from"/tailwind.input.css "$scratch"
(cd "$scratch" && npm init -y && npm install tailwindcss@4.3.5 @tailwindcss/cli@4.3.5 &&
  npx tailwindcss -i tailwind.input.css -o "$from"/liquid-glass.css)
```

## Updating

Copy the four files over from a newer commit, make the changes above again, generate the CSS,
note the commit here, and check the command bar in both looks, light and dark, and without WebGL2.
