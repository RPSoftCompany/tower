import { expect, test } from '@playwright/test';
import { ref, shallowRef } from 'vue';
import { useVariableTree } from '../../src/components/treegrid/useVariableTree';

const named = (names: string[]) => names.map((name) => ({ id: name, name }));

function setup(names: string[], separator: string | undefined = '/') {
	const variables = shallowRef(named(names));
	const filter = ref('');
	const split = ref<string | undefined>(separator);
	const scope = ref('one');
	const loading = ref(false);
	const tree = useVariableTree({
		variables: () => variables.value,
		matching: () =>
			variables.value.filter(({ name }) => name.includes(filter.value)),
		filter: () => filter.value,
		separator: () => split.value,
		scope: () => scope.value,
		loading: () => loading.value,
	});
	const shown = () =>
		tree.nodes.value.map(
			(node) =>
				`${'  '.repeat(node.depth)}${node.label}${node.kind === 'group' ? '>' : ''}`,
		);
	const group = (label: string) => {
		const node = tree.nodes.value.find(
			(el) => el.kind === 'group' && el.label === label,
		);
		if (node?.kind !== 'group') throw new Error(`No group ${label}`);
		return node.id;
	};
	return { tree, variables, filter, split, scope, loading, shown, group };
}

const names = ['app', 'app/name', 'db/a/host', 'db/b/host', 'zone'];

test('starts collapsed, with a variable and a group of the same path apart', () => {
	const { tree, shown, group } = setup(names);
	expect(shown()).toEqual(['app', 'app>', 'db>', 'zone']);
	expect(new Set(tree.nodes.value.map(({ id }) => id)).size).toBe(4);
	tree.setExpanded([group('app')], true);
	expect(shown()).toEqual(['app', 'app>', '  /name', 'db>', 'zone']);
	expect(tree.counts.value.get(group('db'))).toBe(2);
});

test('expands and collapses every group', () => {
	const { tree, shown } = setup(names);
	tree.expandAll();
	expect(shown()).toHaveLength(9);
	tree.collapseAll();
	expect(shown()).toHaveLength(4);
});

test('a filter shows its matches and gives the expansion back', () => {
	const { tree, filter, shown, group } = setup(names);
	tree.setExpanded([group('app')], true);
	const before = shown();
	filter.value = 'b/host';
	expect(shown()).toEqual(['db>', '  /b>', '    /host']);
	// Collapsed for this filter only
	tree.setExpanded([group('db')], false);
	expect(shown()).toEqual(['db>']);
	filter.value = 'host';
	expect(shown()).toHaveLength(5);
	tree.collapseAll();
	filter.value = '';
	expect(shown()).toEqual(before);
});

test('keeps what is expanded through edits, not through another separator', () => {
	const { tree, variables, split, shown, group } = setup(names);
	tree.setExpanded([group('app')], true);
	variables.value = named([...names, 'app/port', 'app.x.y']);
	expect(shown()).toContain('  /port');
	split.value = '.';
	expect(shown()).toContain('app>');
	expect(shown()).not.toContain('  .x>');
	split.value = '/';
	expect(shown()).not.toContain('  /name');
});

test('a group goes with its last variable', () => {
	const { variables, shown } = setup(names);
	variables.value = named(names.filter((el) => el !== 'app/name'));
	expect(shown()).toEqual(['app', 'db>', 'zone']);
});

test('keeps groups while loading again, not for another configuration', () => {
	const { tree, variables, scope, loading, shown, group } = setup(names);
	tree.setExpanded([group('app')], true);
	const before = shown();
	loading.value = true;
	variables.value = [];
	expect(shown()).toEqual(before);
	variables.value = named(names);
	loading.value = false;
	expect(shown()).toEqual(before);
	scope.value = 'two';
	expect(shown()).toEqual(['app', 'app>', 'db>', 'zone']);
});

test('expands the groups of a variable to show it', () => {
	const { tree, filter, shown } = setup(names);
	expect(tree.expandTo('db/b/host')).toBe(true);
	expect(shown()).toEqual([
		'app',
		'app>',
		'db>',
		'  /a>',
		'  /b>',
		'    /host',
		'zone',
	]);
	filter.value = 'app';
	expect(tree.expandTo('zone')).toBe(false);
	expect(tree.expandTo('app')).toBe(true);
});

test('counts and walks thousands of levels without recursion', () => {
	const { tree } = setup([Array(5000).fill('x').join('/')]);
	tree.expandAll();
	expect(tree.nodes.value).toHaveLength(5000);
});
