// `@types/css-tree` only types the package root; these subpaths export the same
// values without loading the parser, lexer and syntax data.
declare module "css-tree/tokenizer" {
  export { tokenize, tokenTypes } from "css-tree";
}

declare module "css-tree/utils" {
  export { ident, string, url } from "css-tree";
}
