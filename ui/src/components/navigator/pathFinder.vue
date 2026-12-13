<template>
	<!-- Find path: saved configurations and levels of constants, by value -->
	<q-dialog v-model="finder.open" no-focus position="top" @hide="reset">
		<q-card
			:aria-labelledby="`${id}-title`"
			class="tower-finder tw:w-160 tw:max-w-full"
			role="dialog"
		>
			<div class="tower-finder__head">
				<h2 :id="`${id}-title`" class="tower-finder__title">Find path</h2>
				<segmented-control
					v-model="kind"
					:options="kinds"
					label="What to find"
				/>
			</div>
			<div class="tower-finder__field">
				<q-input
					v-model="query"
					:aria-activedescendant="
						active >= 0 && items.length > 0
							? `${id}-option-${active}`
							: undefined
					"
					:aria-controls="`${id}-list`"
					:aria-describedby="`${id}-help`"
					:aria-expanded="items.length > 0"
					aria-autocomplete="list"
					autocomplete="off"
					:for="`${id}-field`"
					dense
					label="Values or base names"
					outlined
					role="combobox"
					spellcheck="false"
					@keydown="onKeydown"
				>
					<template #prepend>
						<q-icon name="sym_o_search" size="1.125rem" />
					</template>
				</q-input>
				<p :id="`${id}-help`" class="tower-finder__help">
					Every word must match a value or a base name. Write
					<code>base:value</code> to match one base only.
				</p>
			</div>

			<div v-if="state !== 'idle'" class="tower-finder__results">
				<div
					v-if="state === 'loading' && items.length === 0"
					class="tower-finder__note"
				>
					<q-spinner size="1rem" /> Searching
				</div>
				<div v-else-if="state === 'error'" class="tower-finder__note">
					<q-icon
						class="tower-finder__error"
						name="sym_o_error"
						size="1.125rem"
					/>
					The paths could not be searched.
					<q-btn
						class="tower-link-btn"
						flat
						label="Try again"
						no-caps
						@click="search"
					/>
				</div>
				<div
					v-else-if="state === 'done' && items.length === 0"
					class="tower-finder__note"
				>
					No saved path matches “{{ searched }}”.
				</div>
				<ul
					v-show="items.length > 0"
					:id="`${id}-list`"
					:aria-label="`Paths matching ${searched}`"
					class="tower-finder__list"
					role="listbox"
				>
					<li
						v-for="(item, index) of items"
						:id="`${id}-option-${index}`"
						:key="keyOf(item)"
						:aria-selected="index === active"
						:class="{ 'tower-finder__option--active': index === active }"
						class="tower-finder__option"
						role="option"
						@click="open(item)"
						@mousemove="active = index"
					>
						<q-icon
							:name="
								item.kind === 'constants'
									? 'sym_o_data_object'
									: 'sym_o_settings'
							"
							class="tower-finder__kind-icon"
							size="1.125rem"
						/>
						<span class="tower-finder__body">
							<span class="tower-finder__path">
								<span
									v-for="segment of item.path"
									:key="segment.base"
									class="tower-finder__segment"
								>
									<span class="tower-finder__base">{{ segment.base }}</span>
									<span
										:class="{
											'tower-finder__value--empty': segment.value === EMPTY,
										}"
										class="tower-finder__value"
										>{{ valueText(segment.value) }}</span
									>
								</span>
							</span>
							<span class="tower-finder__meta">
								{{ item.kind === 'constants' ? 'Constants' : 'Configuration' }}
								<template v-if="item.version"> · #{{ item.version }}</template>
								· {{ item.variables }}
								{{ item.variables === 1 ? 'variable' : 'variables' }}
							</span>
						</span>
					</li>
				</ul>
				<p v-if="more && items.length > 0" class="tower-finder__note">
					Only the first {{ items.length }} are shown. Add words to narrow the
					search.
				</p>
			</div>
			<div class="tw:sr-only" role="status">{{ announcement }}</div>
		</q-card>
	</q-dialog>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import { useRouter } from 'vue-router';
import { towerAxios } from 'boot/axios';
import { pathFinderStore } from 'stores/pathFinder';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import {
	EMPTY,
	urlOf,
	valueText,
} from 'components/navigator/configurationPath';

interface FoundPath {
	kind: 'configuration' | 'constants';
	path: Array<{ base: string; value: string }>;
	variables: number;
	version?: number;
}

const DELAY = 200;

const finder = pathFinderStore();
const router = useRouter();
const id = useId();

const kinds = [
	{ label: 'All', value: 'all' },
	{ label: 'Configurations', value: 'configuration' },
	{ label: 'Constants', value: 'constants' },
];

const query = ref('');
const kind = ref('all');
const items = ref<FoundPath[]>([]);
const more = ref(false);
const active = ref(-1);
const searched = ref('');
const state = ref<'idle' | 'loading' | 'done' | 'error'>('idle');

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;

const keyOf = (item: FoundPath) => `${item.kind}:${JSON.stringify(item.path)}`;

const announcement = computed(() => {
	if (state.value === 'loading') {
		return 'Searching';
	}
	if (state.value === 'error') {
		return 'The paths could not be searched.';
	}
	if (state.value === 'done') {
		const count = items.value.length;
		return count === 0
			? 'No saved path matches.'
			: `${count}${more.value ? ' or more' : ''} ${count === 1 ? 'path' : 'paths'} found.`;
	}
	return '';
});

const search = async () => {
	const q = query.value.trim();
	controller?.abort();
	if (!q) {
		items.value = [];
		more.value = false;
		state.value = 'idle';
		return;
	}
	controller = new AbortController();
	const signal = controller.signal;
	state.value = 'loading';
	try {
		const response = await towerAxios.get('/configurations/paths', {
			params: { q, kind: kind.value, limit: 20 },
			signal,
		});
		items.value = response.data.items;
		more.value = response.data.more;
		searched.value = q;
		active.value = items.value.length > 0 ? 0 : -1;
		state.value = 'done';
	} catch (e) {
		if (!signal.aborted) {
			items.value = [];
			state.value = 'error';
		}
	}
};

watch([query, kind], () => {
	clearTimeout(timer);
	timer = setTimeout(search, DELAY);
});

// Focused at once, not after the dialog's transition: typing right after
// Ctrl+K is kept
watch(
	() => finder.open,
	(value) => {
		if (value) {
			void nextTick(() => document.getElementById(`${id}-field`)?.focus());
		}
	},
);

const open = (item: FoundPath) => {
	finder.open = false;
	const url = urlOf(item.path.map((el) => ({ name: el.value })));
	void router.push(`/configuration${url}`);
};

const onKeydown = (event: KeyboardEvent) => {
	const count = items.value.length;
	if (event.key === 'ArrowDown' && count > 0) {
		active.value = (active.value + 1) % count;
	} else if (event.key === 'ArrowUp' && count > 0) {
		active.value = (active.value - 1 + count) % count;
	} else if (event.key === 'Enter' && active.value >= 0 && count > 0) {
		open(items.value[active.value]!);
	} else {
		return;
	}
	event.preventDefault();
	void nextTick(() =>
		document
			.getElementById(`${id}-option-${active.value}`)
			?.scrollIntoView({ block: 'nearest' }),
	);
};

// Opened again, it starts empty
const reset = () => {
	clearTimeout(timer);
	controller?.abort();
	query.value = '';
	items.value = [];
	more.value = false;
	active.value = -1;
	state.value = 'idle';
};
</script>
