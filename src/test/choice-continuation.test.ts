import { strict as assert } from "node:assert";
import * as vscode from "vscode";

suite("Ink choice continuation", () => {
    test("can be disabled without changing sticky choices or doc comments", async () => {
        await vscode.extensions.getExtension("drincs-productions.pixi-vn-ink-vscode")?.activate();
        const config = vscode.workspace.getConfiguration("ink");
        const key = "continueChoicesOnEnter";
        const original = config.inspect<boolean>(key)?.globalValue;
        const enterAfter = async (content: string) => {
            const document = await vscode.workspace.openTextDocument({ language: "ink", content });
            const editor = await vscode.window.showTextDocument(document);
            const end = document.positionAt(content.length);
            editor.selection = new vscode.Selection(end, end);
            await vscode.commands.executeCommand("type", { text: "\n" });
            return document.lineAt(1).text.trim();
        };

        try {
            await config.update(key, true, vscode.ConfigurationTarget.Global);
            assert.equal(await enterAfter("* choice"), "*");
            await config.update(key, false, vscode.ConfigurationTarget.Global);
            assert.equal(await enterAfter("* choice"), "");
            assert.equal(await enterAfter("+ choice"), "");
            assert.equal(await enterAfter("/** comment"), "*");
        } finally {
            await config.update(key, original, vscode.ConfigurationTarget.Global);
        }
    });
});
