import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import { EnamadSeal } from "@/components/layout/EnamadSeal";

test("eNamad seal uses React-safe referrerPolicy and keeps official verifier attributes", () => {
  const source = readFileSync("src/components/layout/EnamadSeal.tsx", "utf8");
  const markup = renderToStaticMarkup(createElement(EnamadSeal));

  assert.equal(
    (markup.match(/referrerPolicy="origin"/g) ?? []).length,
    2,
    "the link and image both render React's recognized referrerPolicy property",
  );
  assert.match(source, /referrerPolicy="origin"/);
  assert.doesNotMatch(source, /\breferrerpolicy\s*:/,
    "lowercase attribute names are not passed as invalid React JSX properties");
  assert.match(markup, /<img[^>]*\scode="oCrhP8XqMCf5jcvLC68IHMTqcdQD2I4y"/);
});
