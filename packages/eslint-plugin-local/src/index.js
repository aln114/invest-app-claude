// @ts-check
/**
 * local/no-float-money (typed rule)
 *  1. No arithmetic/comparison operators or unary +/- on Money or Ratio values.
 *  2. No Number()/parseFloat()/parseInt()/unary + on Money, Ratio, or money-named values.
 *  3. No `number` type on money-named properties, variables or parameters.
 * Money-named: ends in price|ltp|close|open|high|low|amount|charge(s)|cost|pnl|proceeds|
 *              brokerage|gmp|nav|bid|ask|change|value|tick_?size|mtm (case-insensitive).
 */
import { ESLintUtils } from '@typescript-eslint/utils';

const MONEY_NAME = /(?:^|[a-z0-9_])(price|ltp|close|open|high|low|amount|charges?|cost|pnl|proceeds|brokerage|gmp|nav|bid|ask|change|value|tick_?size|mtm)$/i;
const ARITH = new Set(['+', '-', '*', '/', '%', '**', '<', '>', '<=', '>=']);
const DECIMAL_TYPES = new Set(['Money', 'Ratio']);

/** @param {import('@typescript-eslint/utils').TSESTree.Node} n */
function nameOf(n) {
  if (n.type === 'Identifier') return n.name;
  if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier') return n.property.name;
  if (n.type === 'ChainExpression') return nameOf(n.expression);
  return null;
}

const rule = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      opOnMoney: 'Operator "{{op}}" on {{t}}: use Money methods (plus/minus/times/cmp). Floats are banned for money.',
      castMoney: '{{fn}}() on a money value: parse prices with Money.of(string) only.',
      numberTypedMoney: '"{{name}}" looks like money but is typed `number`. Use Money (or a decimal string at I/O boundaries).',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();
    /** @param {import('@typescript-eslint/utils').TSESTree.Node} n */
    const decType = (n) => {
      const t = services.getTypeAtLocation(n);
      const parts = t.isUnion() ? t.types : [t];
      for (const p of parts) {
        const s = p.getSymbol() ?? p.aliasSymbol;
        if (s && DECIMAL_TYPES.has(s.getName())) return s.getName();
      }
      void checker;
      return null;
    };
    /** @param {import('@typescript-eslint/utils').TSESTree.Node} n */
    const moneyish = (n) => decType(n) ?? (MONEY_NAME.test(nameOf(n) ?? '') ? 'money-named value' : null);

    /** @param {import('@typescript-eslint/utils').TSESTree.Node} node @param {string} name @param {any} ann */
    const checkAnnotation = (node, name, ann) => {
      if (!ann || !MONEY_NAME.test(name)) return;
      const t = ann.typeAnnotation;
      const isNum = t.type === 'TSNumberKeyword' || (t.type === 'TSUnionType' && t.types.some((/** @type {any} */ x) => x.type === 'TSNumberKeyword'));
      if (isNum) context.report({ node, messageId: 'numberTypedMoney', data: { name } });
    };

    return {
      BinaryExpression(node) {
        if (!ARITH.has(node.operator)) return;
        const t = (node.left.type !== 'PrivateIdentifier' && decType(node.left)) || decType(node.right);
        if (t) context.report({ node, messageId: 'opOnMoney', data: { op: node.operator, t } });
      },
      AssignmentExpression(node) {
        if (['+=', '-=', '*=', '/=', '%=', '**='].includes(node.operator)) {
          const t = decType(node.left) || decType(node.right);
          if (t) context.report({ node, messageId: 'opOnMoney', data: { op: node.operator, t } });
        }
      },
      UnaryExpression(node) {
        if (node.operator !== '+' && node.operator !== '-') return;
        const t = node.operator === '+' ? moneyish(node.argument) : decType(node.argument);
        if (t) context.report({ node, messageId: node.operator === '+' ? 'castMoney' : 'opOnMoney', data: { op: node.operator, t, fn: 'unary +' } });
      },
      CallExpression(node) {
        const c = node.callee;
        const fn = c.type === 'Identifier' ? c.name
          : c.type === 'MemberExpression' && c.object.type === 'Identifier' && c.object.name === 'Number' && c.property.type === 'Identifier' ? `Number.${c.property.name}` : null;
        if (!fn || !['Number', 'parseFloat', 'parseInt', 'Number.parseFloat', 'Number.parseInt'].includes(fn)) return;
        const arg = node.arguments[0];
        if (arg && arg.type !== 'SpreadElement' && moneyish(arg)) context.report({ node, messageId: 'castMoney', data: { fn } });
      },
      TSPropertySignature(node) {
        if (node.key.type === 'Identifier') checkAnnotation(node, node.key.name, node.typeAnnotation);
      },
      PropertyDefinition(node) {
        if (node.key.type === 'Identifier') checkAnnotation(node, node.key.name, node.typeAnnotation);
      },
      VariableDeclarator(node) {
        if (node.id.type === 'Identifier') checkAnnotation(node, node.id.name, node.id.typeAnnotation);
      },
      Identifier(node) {
        // function parameters
        const p = node.parent;
        if (p && (p.type === 'FunctionDeclaration' || p.type === 'ArrowFunctionExpression' || p.type === 'FunctionExpression') && p.params.includes(node)) {
          checkAnnotation(node, node.name, node.typeAnnotation);
        }
      },
    };
  },
});

export default { rules: { 'no-float-money': rule } };
