declare module "js-beautify/js/lib/beautify-html.js" {
  export interface HtmlBeautifyOptions {
    indent_size?: number;
    indent_char?: string;
    indent_with_tabs?: boolean;
    eol?: string;
    end_with_newline?: boolean;
    indent_level?: number;
    preserve_newlines?: boolean;
    max_preserve_newlines?: number;
    space_in_paren?: boolean;
    space_in_empty_paren?: boolean;
    wrap_line_length?: number;
    indent_inner_html?: boolean;
    indent_body_inner_html?: boolean;
    indent_head_inner_html?: boolean;
    indent_scripts?: "keep" | "separate" | "normal";
    wrap_attributes?:
      | "auto"
      | "force"
      | "force-aligned"
      | "force-expand-multiline"
      | "aligned-multiple"
      | "preserve"
      | "preserve-aligned";
    extra_liners?: string[];
    inline?: string[];
    inline_custom_elements?: boolean;
    unformatted?: string[];
    content_unformatted?: string[];
    space_before_self_closing_tag?: boolean;
  }

  export function html_beautify(source: string, options?: HtmlBeautifyOptions): string;
}
