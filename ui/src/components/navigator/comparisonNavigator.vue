<template>
	<!--
		The configuration path of Archive and Time archive: it is chosen, then
		added to the comparison; it stays chosen after it is added. The page's
		attributes (its class) go to the navigator, not to the dialog beside it
	-->
	<configuration-navigator
		v-bind="$attrs"
		:selection="selection"
		@change="onChange"
	>
		<template #actions>
			<pin-path-button v-if="complete" :path="values" />
			<q-btn
				class="tower-btn-secondary"
				flat
				icon="sym_o_account_tree"
				label="Browse hierarchy"
				no-caps
				@click="browsing = true"
			/>
			<find-path-button />
		</template>
		<template #footer>
			<div
				class="tw:flex tw:flex-wrap tw:items-center tw:gap-x-3 tw:gap-y-1 tw:w-full"
			>
				<span class="tower-meta">
					<span class="tower-meta__version">{{ count }} of {{ max }}</span>
					<span
						:class="{ 'tower-comparison__problem': status === 'error' }"
						class="tower-meta__item"
						role="status"
						>{{ hint }}</span
					>
					<q-btn
						v-if="status === 'error' && count < max"
						class="tower-link-btn"
						flat
						label="Try again"
						no-caps
						@click="check"
					/>
				</span>
				<q-btn
					:disable="!canAdd"
					class="tower-btn-secondary tower-comparison__add tw:ml-auto"
					flat
					icon="sym_o_add"
					label="Add to comparison"
					@click="add"
				/>
			</div>
		</template>
	</configuration-navigator>
	<hierarchy-browser
		v-model="browsing"
		:confirmation-of="confirmationOf"
		:selection="selection"
		@apply="onChange"
	/>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { towerAxios } from 'boot/axios';
import { basesStore } from 'stores/bases';
import { configurationModelsStore } from 'stores/configurationModels';
import { PathValues, pathPreferencesStore } from 'stores/pathPreferences';
import { FinderTarget, FoundValues, pathFinderStore } from 'stores/pathFinder';
import ConfigurationNavigator from 'components/navigator/configurationNavigator.vue';
import HierarchyBrowser, {
	BrowserConfirmation,
} from 'components/navigator/hierarchyBrowser.vue';
import FindPathButton from 'components/navigator/findPathButton.vue';
import PinPathButton from 'components/navigator/pinPathButton.vue';
import {
	EMPTY,
	emptySelection,
	isValid,
	kindOf,
	PathContext,
	PathSegment,
	PathSelection,
	pathKey,
	pathText,
	segmentsOf,
} from 'components/navigator/configurationPath';

export interface ComparisonPath {
	// Values of every base, null where the configuration has none
	where: Record<string, unknown>;
	text: string;
	path: PathValues;
}

const props = withDefaults(defineProps<{ count: number; max?: number }>(), {
	max: 4,
});

defineOptions({ inheritAttrs: false });
const emit = defineEmits<{ add: [path: ComparisonPath] }>();

const baseSt = basesStore();
const modelsSt = configurationModelsStore();
const preferencesSt = pathPreferencesStore();
const finder = pathFinderStore();

const context = computed<PathContext>(() => ({
	bases: baseSt.getBases,
	models: modelsSt.byBase,
}));

const selection = ref<PathSelection>(emptySelection());
const browsing = ref(false);

const segments = computed(() => segmentsOf(selection.value, context.value));
const valid = computed(() => isValid(segments.value));
const kind = computed(() => kindOf(segments.value, context.value));
const complete = computed(() => valid.value && kind.value === 'configuration');
const values = computed<PathValues>(() =>
	segments.value.map((el) => ({ base: el.base.name, value: el.name })),
);

const onChange = (next: PathSelection) => {
	selection.value = next;
};

// Partial paths are steps on the way; what is applied is only selected
const confirmationOf = (
	path: Array<PathSegment>,
	_kind: unknown,
	ok: boolean,
): BrowserConfirmation => ({
	label: 'Apply selection',
	reason:
		path.length === 0
			? 'Choose a value first.'
			: ok
				? undefined
				: 'Change the values marked first.',
});

// Whether the configuration selected has saved versions
const status = ref<
	'idle' | 'checking' | 'available' | 'none' | 'error' | 'forbidden'
>('idle');
let checking = 0;

const whereOf = (path: Array<PathSegment>) => {
	const where: Record<string, unknown> = {};
	for (const base of baseSt.getBases) {
		where[base.name] = { $eq: null };
	}
	for (const segment of path) {
		if (segment.name !== EMPTY) {
			where[segment.base.name] = segment.name;
		}
	}
	return where;
};

const check = async () => {
	const token = ++checking;
	if (!complete.value) {
		status.value = 'idle';
		return;
	}
	status.value = 'checking';
	try {
		const response = await towerAxios.get(
			`configurations/count?filter=${encodeURIComponent(
				JSON.stringify({ where: whereOf(segments.value) }),
			)}`,
		);
		if (token === checking) {
			status.value = Number(response.data) > 0 ? 'available' : 'none';
		}
	} catch (e: any) {
		if (token === checking) {
			status.value = e?.response?.status === 403 ? 'forbidden' : 'error';
		}
	}
};

watch(
	() => (complete.value ? pathKey(segments.value) : ''),
	() => void check(),
	{ immediate: true },
);

const canAdd = computed(
	() => props.count < props.max && status.value === 'available',
);

const hint = computed(() => {
	if (props.count >= props.max) {
		return 'The comparison is full; remove a configuration to add another';
	}
	if (segments.value.length === 0) {
		return 'Select a complete configuration path';
	}
	if (!valid.value) {
		return 'Change the values marked above';
	}
	if (kind.value !== 'configuration') {
		return 'Choose a value for every base to add its configuration';
	}
	switch (status.value) {
		case 'checking':
			return 'Checking saved versions';
		case 'none':
			return 'No saved versions';
		case 'error':
			return 'Saved versions could not be checked';
		case 'forbidden':
			return 'You may not view this configuration';
		default:
			return 'Ready to add';
	}
});

const add = () => {
	if (!canAdd.value) {
		return;
	}
	emit('add', {
		where: whereOf(segments.value),
		text: pathText(segments.value),
		path: values.value,
	});
	void preferencesSt.visit(towerAxios, {
		kind: 'configuration',
		path: values.value,
	});
};

// Find path puts a configuration here, instead of opening it
const target: FinderTarget = {
	choose: (path: FoundValues) => {
		selection.value = {
			values: Object.fromEntries(path.map((el) => [el.base, el.value])),
			depth: path.length,
		};
	},
};

onMounted(() => {
	finder.setTarget(target);
	void modelsSt.load(towerAxios);
	void preferencesSt.load(towerAxios);
});

onBeforeUnmount(() => finder.clearTarget(target));
</script>
