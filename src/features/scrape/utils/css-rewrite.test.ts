import { describe, expect, it } from "vitest";
import { cssUrl, rewriteCss } from "~/features/scrape/utils/css-rewrite";

const tag = (value: string) => cssUrl(`seen:${value}`);

describe("rewriteCss", () => {
  it("rewrites quoted, unquoted and escaped url() references only", () => {
    const css = `.a{background:url(img/a.png)}.b{background:url( "img/b (1).png" )}.c{content:"url(x)"}/* url(y) */.d{--bg:url('d.png')}.e{src:u\\72l(f.woff2)}`;
    expect(rewriteCss(css, { url: tag })).toBe(
      `.a{background:url("seen:img/a.png")}.b{background:url("seen:img/b (1).png")}.c{content:"url(x)"}/* url(y) */.d{--bg:url("seen:d.png")}.e{src:url("seen:f.woff2")}`,
    );
  });

  it("rewrites image-set() strings but not their type() hints", () => {
    const css = `.a{background-image:image-set("a.avif" type("image/avif"), url(a.png) 2x)}`;
    expect(rewriteCss(css, { url: tag })).toBe(
      `.a{background-image:image-set(url("seen:a.avif") type("image/avif"), url("seen:a.png") 2x)}`,
    );
  });

  it("hands each @import with its conditions to the import rule", () => {
    const imports: Array<[string, string]> = [];
    const out = rewriteCss(
      `@import "a.css";@import url(b.css) layer(x) screen and (min-width:10px);.z{color:red}`,
      {
        url: tag,
        importRule: (value, condition) => {
          imports.push([value, condition]);
          return `/*${value}*/`;
        },
      },
    );
    expect(imports).toEqual([
      ["a.css", ""],
      ["b.css", "layer(x) screen and (min-width:10px)"],
    ]);
    expect(out).toBe("/*a.css*//*b.css*/.z{color:red}");
  });

  it("replaces :defined and prefers-color-scheme only when asked", () => {
    const css = `x-a:not(:defined){opacity:0}@media (prefers-color-scheme: dark){a{b:c}}`;
    expect(rewriteCss(css, { url: tag })).toBe(css);
    expect(
      rewriteCss(css, {
        url: tag,
        definedSelector: true,
        colorScheme: (scheme) => `(scheme-was:${scheme})`,
      }),
    ).toBe(`x-a:not(:is(*)){opacity:0}@media (scheme-was:dark){a{b:c}}`);
  });
});
