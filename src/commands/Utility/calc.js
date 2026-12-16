const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require("discord.js");
/**
 * Provides a Discord slash command to perform mathematical calculations using the mathjs library.
 *
 * The `calculate` command allows users to enter a mathematical expression, which is then evaluated and the result is returned in an embed message.
 * The command can handle a wide range of mathematical operations and functions, including arithmetic, trigonometry, logarithms, and more.
 *
 * @module commands/utility/calc
 * @param {string} expression - The mathematical expression to calculate (e.g., '2 + 5 * 3').
 * @returns {Promise<void>} - Resolves when the calculation result is sent as a reply to the user's interaction.
 */

const math = require("mathjs"); // Import mathjs
const { handleError } = require("../../utils/errorHandler");
const { renderLatexToPng } = require("../../utils/renderLatex");

// Cache for built-in math functions/constants to avoid repeated lookups
const MATH_BUILTINS = new Set(Object.keys(math));

// Functions/nodes disallowed to prevent synchronous CPU/memory exhaustion on the event loop
const DISALLOWED_FUNCTIONS = new Set([
    "import",
    "createUnit",
    "evaluate",
    "parse",
    "simplify",
    "derivative",
    "compile",
    "resolve",
    "ones",
    "zeros",
    "identity",
    "range",
    "matrix",
    "reshape",
    "resize",
    "kron",
]);

function assertSafeAst(node) {
    let nodeCount = 0;
    node.traverse((n) => {
        nodeCount++;
        if (nodeCount > 200) {
            throw new Error("Expression is too complex");
        }
        if (n.isRangeNode || n.isAssignmentNode || n.isFunctionAssignmentNode) {
            throw new Error("Ranges and assignments are not allowed in expressions");
        }
        if (n.isSymbolNode && DISALLOWED_FUNCTIONS.has(n.name)) {
            throw new Error(`Function "${n.name}" is not permitted`);
        }
        if (n.isFunctionNode && n.fn?.name === "factorial") {
            const arg = n.args?.[0];
            if (arg?.isConstantNode && Number(arg.value) > 170) {
                throw new Error("Factorial argument exceeds safe limit (max 170)");
            }
        }
        if (n.isOperatorNode && n.fn === "factorial") {
            const arg = n.args?.[0];
            if (arg?.isConstantNode && Number(arg.value) > 170) {
                throw new Error("Factorial argument exceeds safe limit (max 170)");
            }
        }
    });
}

module.exports = {
    cooldown: 5,
    data: new SlashCommandBuilder()
        .setName("calculate")
        .setDescription("Perform a calculation using mathjs.")
        .addStringOption((option) =>
            option
                .setName("expression")
                .setDescription("The mathematical expression to calculate (e.g., 2 + 5 * 3)")
                .setMaxLength(300)
                .setRequired(true),
        )
        .addStringOption((option) =>
            option
                .setName("vars")
                .setDescription('Variable assignments, e.g. x=2,y=3 or {"x":2,"y":3}')
                .setMaxLength(300)
                .setRequired(false),
        ),
    description_full:
        "Perform mathematical calculations using the mathjs library. This command can handle a wide range of mathematical operations and functions.",
    usage: "/calculate <expression>",
    examples: [
        "/calculate 2 + 2",
        "/calculate sin(45) * cos(30)",
        "/calculate sqrt(16) + log(100)",
    ],
    async execute(interaction) {
        await interaction.deferReply();

        const expression = interaction.options.getString("expression");
        const varsStr = interaction.options.getString("vars");

        // Parse variables into a mathjs scope
        const scope = parseVariables(varsStr);

        try {
            // Parse and validate the expression AST before simplification/evaluation
            const node = math.parse(expression);
            assertSafeAst(node);
            const simplified = math.simplify(node);

            // Detect unbound symbols (variables not provided in scope and not built-ins)
            const hasUnbound = hasUnboundSymbols(node, scope);

            // Evaluate numerically only when no unbound symbols
            let result;
            if (!hasUnbound) {
                result = node.evaluate(scope);
            } else {
                result = simplified; // symbolic result
            }

            // Build LaTeX strings
            const latexExpr = node.toTex({ parenthesis: "keep", implicit: "show" });
            const latexSimplified = simplified.toTex({ parenthesis: "keep", implicit: "show" });
            const latexResult = resultToLatex(result);

            const embed = new EmbedBuilder()
                .setColor("#0099ff")
                .setTitle("🧮 Calculation Result")
                .addFields(
                    {
                        name: "Expression (LaTeX):",
                        value: "```tex\n" + latexExpr + "\n```",
                        inline: false,
                    },
                    {
                        name: "Simplified (LaTeX):",
                        value: "```tex\n" + latexSimplified + "\n```",
                        inline: false,
                    },
                    {
                        name: "Result (plain):",
                        value:
                            typeof result === "object" &&
                            result &&
                            typeof result.toString === "function"
                                ? "`" + result.toString() + "`"
                                : "`" + String(result) + "`",
                        inline: false,
                    },
                )
                .setTimestamp();

            // If variables were provided, show them for clarity
            if (Object.keys(scope).length > 0) {
                const varsDisplay = Object.entries(scope)
                    .map(
                        ([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`,
                    )
                    .join(", ");
                embed.addFields({
                    name: "Variables:",
                    value: "```\n" + varsDisplay + "\n```",
                    inline: false,
                });
            }

            // Render images for expression, simplified, and result LaTeX
            const [exprPng, simplifiedPng, resultPng] = await Promise.all([
                renderLatexToPng(latexExpr, { display: true, padding: 12, background: "#ffffff" }),
                renderLatexToPng(latexSimplified, {
                    display: true,
                    padding: 12,
                    background: "#ffffff",
                }),
                renderLatexToPng(latexResult, {
                    display: true,
                    padding: 12,
                    background: "#ffffff",
                }),
            ]);

            const files = [
                { attachment: exprPng, name: "expression.png" },
                { attachment: simplifiedPng, name: "simplified.png" },
                { attachment: resultPng, name: "result.png" },
            ];

            // Create separate embeds for each image
            const exprEmbed = new EmbedBuilder()
                .setColor("#0099ff")
                .setTitle("Expression (image)")
                .setImage("attachment://expression.png");

            const simplifiedEmbed = new EmbedBuilder()
                .setColor("#0099ff")
                .setTitle("Simplified (image)")
                .setImage("attachment://simplified.png");

            const resultEmbed = new EmbedBuilder()
                .setColor("#0099ff")
                .setTitle("Result (image)")
                .setImage("attachment://result.png");

            await interaction.editReply({
                embeds: [embed, exprEmbed, simplifiedEmbed, resultEmbed],
                files,
            });
        } catch (error) {
            handleError("Error calculating expression:", error);
            await interaction.editReply({
                content: "❌ Invalid or unsupported mathematical expression. Please check your input.",
            });
        }
    },
};

/**
 * Parse variable assignments from a string
 * @param {string|null} varsStr - Variable string in format "x=2,y=3" or JSON
 * @returns {Object} Scope object with parsed variables
 */
function parseVariables(varsStr) {
    const scope = {};
    if (!varsStr || !varsStr.trim()) return scope;

    const raw = varsStr.trim();
    try {
        if (raw.startsWith("{") && raw.endsWith("}")) {
            const obj = JSON.parse(raw);
            for (const [k, v] of Object.entries(obj)) {
                if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) {
                    scope[k] = typeof v === "string" ? evaluateOrString(v) : v;
                }
            }
        } else {
            // Parse CSV/semicolon/space-separated pairs like x=2,y=3
            const pairs = raw.split(/[,;\s]+/).filter(Boolean);
            for (const p of pairs) {
                const idx = p.indexOf("=");
                if (idx === -1) continue;
                const key = p.slice(0, idx).trim();
                const valStr = p.slice(idx + 1).trim();
                if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
                scope[key] = evaluateOrString(valStr);
            }
        }
    } catch {
        // If parsing variables fails, proceed without them
    }
    return scope;
}

/**
 * Evaluate a string as math or return as-is
 * @param {string} valStr - Value string to evaluate
 * @returns {*} Evaluated or original value
 */
function evaluateOrString(valStr) {
    try {
        const parsed = math.parse(valStr);
        assertSafeAst(parsed);
        return parsed.evaluate({});
    } catch {
        return valStr;
    }
}

/**
 * Check if node has unbound symbols
 * @param {Object} node - Math.js parse node
 * @param {Object} scope - Variable scope
 * @returns {boolean} True if unbound symbols exist
 */
function hasUnboundSymbols(node, scope) {
    let found = false;
    node.traverse((n) => {
        if (found) return; // Early exit if already found
        if (n && n.isSymbolNode) {
            const name = n.name;
            // Use safe call to Object.prototype.hasOwnProperty to avoid accessing prototype methods
            if (Object.prototype.hasOwnProperty.call(scope, name) || MATH_BUILTINS.has(name))
                return;
            found = true;
        }
    });
    return found;
}

/**
 * Convert result to LaTeX representation
 * @param {*} result - Result value
 * @returns {string} LaTeX string
 */
function resultToLatex(result) {
    if (result && typeof result === "object" && typeof result.toTex === "function") {
        return result.toTex({ parenthesis: "keep", implicit: "show" });
    }
    try {
        // Format and parse back to get proper LaTeX
        const formatted = math.format(result, { precision: 14 });
        const resultNode = math.parse(formatted);
        return resultNode.toTex({ parenthesis: "keep", implicit: "show" });
    } catch {
        return String(result);
    }
}
