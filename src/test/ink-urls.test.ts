import { strict as assert } from "node:assert";
import { Compiler } from "inkjs/compiler/Compiler";
import * as vscode from "vscode";
import { checkUnescapedUrls, escapeInkUrlActions } from "../utils/ink-urls";

suite("Ink editor URLs", () => {
    const escaped = String.raw`https:/\/example.com`;
    const open = (content: string) => vscode.workspace.openTextDocument({ language: "ink", content });

    test("warns only on the unescaped scheme and fixes exactly the scheme", async () => {
        const document = await open("Visit https://example.com");
        const diagnostics: vscode.Diagnostic[] = [];
        checkUnescapedUrls(document, diagnostics);
        assert.equal(diagnostics.length, 1);
        assert.equal(diagnostics[0].severity, vscode.DiagnosticSeverity.Warning);
        assert.equal(document.getText(diagnostics[0].range), "https://");

        const [action] = escapeInkUrlActions(document, diagnostics);
        assert.equal(action.kind?.value, vscode.CodeActionKind.QuickFix.value);
        assert.ok(action.edit);
        assert.ok(await vscode.workspace.applyEdit(action.edit));
        assert.equal(document.getText(), "Visit " + escaped);
        assert.deepEqual(escapeInkUrlActions(document, diagnostics), []);
        const updated: vscode.Diagnostic[] = [];
        checkUnescapedUrls(document, updated);
        assert.deepEqual(updated, []);
        assert.equal(new Compiler(document.getText() + "\n-> END").Compile().ContinueMaximally(), "Visit https://example.com\n");
    });

    test("ignores comments and warns after a block comment or inside an Ink string", async () => {
        const document = await open([
            "// https://ignored.example /*",
            "/* https://ignored.example",
            escaped,
            "*/ Visit http://example.com",
            'VAR url = "https://example.com"',
            "Already escaped " + escaped,
        ].join("\n"));
        const diagnostics: vscode.Diagnostic[] = [];
        checkUnescapedUrls(document, diagnostics);
        assert.deepEqual(diagnostics.map((item) => [item.range.start.line, document.getText(item.range)]), [
            [3, "http://"],
            [4, "https://"],
        ]);
    });

    test("registers complete escaped links alongside VS Code's native links", async () => {
        const second = String.raw`http:/\/other.example/path?q=1`;
        const document = await open([
            "[" + escaped + "] and (" + second + ").",
            "// " + escaped,
            "/* " + escaped + " */",
            String.raw`https:/\/:bad`,
            "// https://native.example",
        ].join("\n"));
        await vscode.extensions.getExtension("drincs-productions.pixi-vn-ink-vscode")?.activate();
        const links = await vscode.commands.executeCommand<vscode.DocumentLink[]>("vscode.executeLinkProvider", document.uri);
        const inkLinks = links.filter((link) => document.getText(link.range).includes("\\"));
        assert.deepEqual(inkLinks.map((link) => [document.getText(link.range), link.target?.toString(true)]), [
            [escaped, "https://example.com/"],
            [second, "http://other.example/path?q=1"],
        ]);
        assert.equal(links.filter((link) => document.getText(link.range) === "https://native.example").length, 1);
    });
});
