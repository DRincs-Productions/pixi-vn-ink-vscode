import {
    CodeAction,
    CodeActionKind,
    Diagnostic,
    DiagnosticSeverity,
    DocumentLink,
    l10n,
    Range,
    type TextDocument,
    Uri,
    WorkspaceEdit,
} from "vscode";

const diagnosticCode = "ink.unescapedUrl";
const escapeScheme = (scheme: string) => scheme.replace("://", ":/\\/");

function scanUrls(document: TextDocument) {
    const warnings: Range[] = [];
    const links: DocumentLink[] = [];
    // Ink strips comments before parsing text or strings. Match the scheme before
    // its // so we can diagnose it, then treat the rest of that line as a comment.
    const tokens = /\/\*|\*\/|\/\/|\bhttps?:(?:\/\/|\/\\\/)/gi;
    const urlSuffix = /^(?:\[[\da-f:.]+\])?(?:(?!\/\/|\/\*|->)[^\s<>"'\\{}|[\]])*/i;
    let inBlockComment = false;

    for (let line = 0; line < document.lineCount; line++) {
        const text = document.lineAt(line).text;
        const isInclude = /^\s*INCLUDE\s/.test(text);
        tokens.lastIndex = 0;

        for (const match of text.matchAll(tokens)) {
            const [token] = match;
            if (inBlockComment) {
                if (token === "*/") inBlockComment = false;
                continue;
            }
            if (token === "/*") {
                inBlockComment = true;
                continue;
            }
            if (token === "*/") continue;
            if (token === "//") break;

            const schemeEnd = match.index + token.length;
            const unescaped = token.endsWith("//");
            if (!isInclude) {
                let suffix = (urlSuffix.exec(text.slice(schemeEnd))?.[0] ?? "").replace(/[.,;!?]+$/, "");
                // Keep balanced parentheses in URLs while excluding surrounding prose or Markdown.
                while (suffix.endsWith(")") && suffix.split(")").length > suffix.split("(").length) {
                    suffix = suffix.slice(0, -1);
                }
                const target = token.replace("\\", "") + suffix;
                const url = suffix && !suffix.startsWith("/") ? URL.parse(target) : null;
                if (url) {
                    if (unescaped) warnings.push(new Range(line, match.index, line, schemeEnd));
                    else
                        links.push(
                            new DocumentLink(
                                new Range(line, match.index, line, schemeEnd + suffix.length),
                                Uri.parse(target),
                            ),
                        );
                }
            }
            if (unescaped) break;
        }
    }

    return { warnings, links };
}

export function checkUnescapedUrls(document: TextDocument, diagnostics: Diagnostic[]) {
    for (const range of scanUrls(document).warnings) {
        const scheme = document.getText(range);
        const diagnostic = new Diagnostic(
            range,
            l10n.t("Escape the URL scheme in Ink: use {0} instead of {1}.", escapeScheme(scheme), scheme),
            DiagnosticSeverity.Warning,
        );
        diagnostic.source = "Ink";
        diagnostic.code = diagnosticCode;
        diagnostics.push(diagnostic);
    }
}

export const inkUrlLinkProvider = {
    provideDocumentLinks(document: TextDocument) {
        return scanUrls(document).links;
    },
};

export function escapeInkUrlActions(document: TextDocument, diagnostics: readonly Diagnostic[]): CodeAction[] {
    const candidates = diagnostics.filter((diagnostic) => diagnostic.code === diagnosticCode);
    if (!candidates.length) return [];

    const { warnings } = scanUrls(document);
    return candidates
        .filter((diagnostic) => warnings.some((range) => range.isEqual(diagnostic.range)))
        .map((diagnostic) => {
            const action = new CodeAction(l10n.t("Escape URL for Ink"), CodeActionKind.QuickFix);
            action.diagnostics = [diagnostic];
            action.isPreferred = true;
            action.edit = new WorkspaceEdit();
            action.edit.replace(document.uri, diagnostic.range, escapeScheme(document.getText(diagnostic.range)));
            return action;
        });
}
