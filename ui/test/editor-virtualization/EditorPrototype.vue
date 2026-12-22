<template>
	<main>
		<h1>Editor virtualization prototype</h1>
		<p>
			{{ rows.length }} synthetic
			{{ constants ? 'constant variables' : 'configuration variables' }} ·
			{{ virtual ? 'Virtual' : 'All rows mounted' }}
		</p>
		<div class="prototype-controls">
			<label
				>Filter variables <input :value="filter" @input="filterRows"
			/></label>
			<button @click="reverseRows">Reverse order</button>
			<button @click="jump(0)">First row</button>
			<button @click="jump(visible.length - 1)">Last row</button>
			<button :disabled="lastEditor === undefined" @click="restoreEditor">
				Return to editor
			</button>
			<button :disabled="!pending" @click="settleReveal()">
				Finish reveal
			</button>
			<button :disabled="!pending" @click="settleReveal(true)">
				Fail reveal
			</button>
		</div>
		<div class="prototype-status" aria-live="polite">
			<span>{{ dirty.size }} dirty</span>
			<span>{{ drafts.get(0)?.value === '' ? '1 invalid' : '0 invalid' }}</span>
			<span>{{ pending }} pending reveals</span>
			<span>{{ aborted }} aborted reveals</span>
		</div>

		<div
			ref="viewport"
			class="prototype-viewport"
			tabindex="0"
			role="region"
			aria-label="Variable rows"
			@scroll.capture="leaveOffscreenEditor"
			@keydown="navigate"
			@focusin="rememberEditor"
		>
			<q-virtual-scroll
				v-if="virtual && viewport"
				ref="windowList"
				:items="visible"
				:scroll-target="viewport"
				:virtual-scroll-item-size="60"
				:virtual-scroll-slice-size="18"
			>
				<template #default="{ item }">
					<prototype-row
						:key="item.id"
						:row="item"
						:constants="constants"
						@update="update"
						@remove="remove"
					/>
				</template>
			</q-virtual-scroll>
			<template v-else-if="!virtual">
				<prototype-row
					v-for="row in visible"
					:key="row.id"
					:row="row"
					:constants="constants"
					@update="update"
					@remove="remove"
				/>
			</template>
		</div>
		<button :disabled="!drafts.has(2)" @click="removePassword">
			Remove synthetic password row
		</button>
		<button :disabled="!drafts.has(2)" @click="changePasswordSource">
			Change synthetic password source
		</button>
	</main>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { filterVariableRows } from '../../src/components/configuration/filterVariableRows';
import PrototypeRow from './PrototypeRow.vue';
import { isDirty, syntheticRows, type Draft } from './rows';
import { aborted, pending, settleReveal } from './syntheticReveal';

const parameters = new URLSearchParams(location.search);
const virtual = parameters.get('mode') !== 'baseline';
const constants = parameters.get('editor') === 'constants';
const count = Math.min(
	10_000,
	Math.max(1, Number(parameters.get('size')) || 100),
);
const originals = syntheticRows(count, constants);
const drafts = reactive(
	new Map(
		originals.map((row) => [
			row.id,
			{ ...row, value: Array.isArray(row.value) ? [...row.value] : row.value },
		]),
	),
);
const rows = computed(() => Array.from(drafts.values()));
const filter = ref('');
const reversed = ref(false);
const dirty = reactive(new Set<number>());
const lastEditor = ref<number>();
const viewport = ref<HTMLElement>();
const windowList = ref<{
	scrollTo(index: number, edge: 'center-force'): void;
}>();

const visible = computed(() => {
	const matching = filterVariableRows(rows.value, filter.value);
	return reversed.value ? [...matching].reverse() : matching;
});

function update(row: Draft, patch: Partial<Draft>) {
	if (drafts.get(row.id) !== row) return;
	Object.assign(row, patch);
	const original = originals[row.id];
	if (original && isDirty(row, original)) dirty.add(row.id);
	else dirty.delete(row.id);
}

function activeRow() {
	const element = document.activeElement?.closest<HTMLElement>('[data-row-id]');
	return element && viewport.value?.contains(element) ? element : undefined;
}

function rememberEditor(event: FocusEvent) {
	const target = event.target;
	if (
		!(target instanceof HTMLElement) ||
		!target.matches('input:not([readonly]), textarea')
	)
		return;
	const id = target.closest<HTMLElement>('[data-row-id]')?.dataset.rowId;
	if (id !== undefined) lastEditor.value = Number(id);
}

function parkFocus() {
	if (activeRow()) viewport.value?.focus({ preventScroll: true });
}

function leaveOffscreenEditor() {
	const row = activeRow();
	if (!row || !viewport.value) return;
	const clip = viewport.value.getBoundingClientRect();
	const rect = row.getBoundingClientRect();
	if (rect.bottom <= clip.top || rect.top >= clip.bottom) parkFocus();
}

async function reverseRows() {
	focusRequest++;
	parkFocus();
	await nextTick();
	reversed.value = !reversed.value;
}

async function filterRows(event: Event) {
	focusRequest++;
	const query = (event.target as HTMLInputElement).value;
	parkFocus();
	await nextTick();
	filter.value = query;
}

async function remove(row: Draft) {
	focusRequest++;
	parkFocus();
	await nextTick();
	if (drafts.get(row.id) !== row) return;
	drafts.delete(row.id);
	dirty.delete(row.id);
	if (lastEditor.value === row.id) lastEditor.value = undefined;
}

function removePassword() {
	const row = drafts.get(2);
	if (row) void remove(row);
}

function changePasswordSource() {
	const row = drafts.get(2);
	if (row?.source) row.source = { ...row.source, id: 'later-version' };
}

let focusRequest = 0;
const frame = () =>
	new Promise<void>((done) => requestAnimationFrame(() => done()));

function mountedRow(id: number) {
	return viewport.value?.querySelector<HTMLElement>(`[data-row-id="${id}"]`);
}

async function jump(index: number, edit = false) {
	const row = visible.value[index];
	if (!row) return;
	const request = ++focusRequest;
	parkFocus();
	const focusOrigin = document.activeElement;
	await nextTick();
	if (virtual && viewport.value) {
		if (index === 0) viewport.value.scrollTop = 0;
		else if (index === visible.value.length - 1)
			viewport.value.scrollTop = viewport.value.scrollHeight;
		else windowList.value?.scrollTo(index, 'center-force');
	} else mountedRow(row.id)?.scrollIntoView({ block: 'nearest' });
	await frame();
	await frame();
	for (let attempt = 0; attempt < 30 && request === focusRequest; attempt++) {
		if (document.activeElement !== focusOrigin) return;
		const element = mountedRow(row.id);
		const clip = viewport.value?.getBoundingClientRect();
		const rect = element?.getBoundingClientRect();
		if (
			element &&
			clip &&
			rect &&
			rect.top < clip.bottom &&
			rect.bottom > clip.top
		) {
			const editor = edit
				? element.querySelector<HTMLElement>(
						'input[aria-label^="Value of"], textarea',
					)
				: undefined;
			(editor ?? element).focus({ preventScroll: true });
			return;
		}
		await frame();
	}
}

function restoreEditor() {
	const index = visible.value.findIndex(({ id }) => id === lastEditor.value);
	if (index >= 0) void jump(index, true);
}

function navigate(event: KeyboardEvent) {
	const row = activeRow();
	if (event.key === 'Escape' && row) {
		parkFocus();
		return;
	}

	if (event.target !== viewport.value && event.target !== row) return;
	const index = visible.value.findIndex(
		({ id }) => id === Number(row?.dataset.rowId),
	);
	switch (event.key) {
		case 'Home':
			event.preventDefault();
			void jump(0);
			break;
		case 'End':
			event.preventDefault();
			void jump(visible.value.length - 1);
			break;
		case 'ArrowDown':
			event.preventDefault();
			void jump(Math.min(index + 1, visible.value.length - 1));
			break;
		case 'ArrowUp':
			event.preventDefault();
			void jump(Math.max(index - 1, 0));
			break;
		case 'Enter':
			if (index >= 0) {
				event.preventDefault();
				void jump(index, true);
			}
			break;
	}
}

onMounted(async () => {
	await nextTick();
	await frame();
	await frame();
	performance.measure('editor-prototype-render', 'editor-prototype-start');
});
</script>
