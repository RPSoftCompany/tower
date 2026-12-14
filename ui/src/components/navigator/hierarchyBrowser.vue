<template>
	<!--
		Browse hierarchy: one column per base of the path (Miller columns), on a
		draft of the path; the page changes only when the draft is applied
	-->
	<q-dialog
		:model-value="modelValue"
		@before-show="start"
		@show="focusCurrent"
		@update:model-value="emit('update:modelValue', $event)"
	>
		<q-card
			:aria-describedby="`${id}-help`"
			:aria-labelledby="`${id}-title`"
			class="tower-browser"
			role="dialog"
		>
			<div class="tower-browser__head">
				<h2 :id="`${id}-title`" class="tower-browser__title">
					Browse hierarchy
				</h2>
				<p :id="`${id}-help`" class="tower-browser__help">
					Choose a value in each column. Changing a value keeps the values after
					it; End the path here removes them.
				</p>
			</div>

			<div v-if="modelsSt.error" class="tower-browser__note">
				<q-icon
					class="tower-browser__error"
					name="sym_o_error"
					size="1.125rem"
				/>
				The values of the bases could not be loaded.
				<q-btn
					class="tower-link-btn"
					flat
					label="Try again"
					no-caps
					@click="modelsSt.load(towerAxios)"
				/>
			</div>
			<div v-else-if="!modelsSt.loaded" class="tower-browser__note">
				<q-spinner size="1rem" /> Loading the values of the bases
			</div>

			<div v-else ref="workspace" class="tower-browser__columns">
				<section
					v-for="(column, index) of columns"
					:key="column.base.name"
					:aria-labelledby="`${id}-base-${index}`"
					:class="{
						'tower-browser__column--next': index === segments.length,
					}"
					class="tower-browser__column"
				>
					<div class="tower-browser__column-head">
						<q-icon
							:name="column.base.icon || 'sym_o_category'"
							class="tower-browser__base-icon"
							size="1rem"
						/>
						<h3 :id="`${id}-base-${index}`" class="tower-browser__base">
							{{ column.base.name }}
						</h3>
						<q-btn
							v-if="index < segments.length - 1"
							:aria-label="`End the path at ${column.base.name}`"
							class="tower-link-btn tower-browser__end"
							flat
							label="End path here"
							no-caps
							@click="endAt(index)"
						/>
						<span
							v-else-if="index === segments.length"
							class="tower-browser__optional"
						>
							Not in the path
						</span>
					</div>
					<q-input
						v-if="column.options.length > FILTER_FROM"
						v-model="filters[column.base.name]"
						:label="`Filter ${column.base.name} values`"
						class="tower-browser__filter"
						clearable
						dense
						outlined
					/>
					<ul
						:aria-labelledby="`${id}-base-${index}`"
						:data-column="index"
						class="tower-browser__list"
						role="listbox"
					>
						<li
							v-for="option of shownOptions(column)"
							:key="option"
							:aria-selected="option === column.current"
							:data-value="option"
							:class="{
								'tower-browser__option--selected': option === column.current,
								'tower-browser__option--empty': option === EMPTY,
								'tower-browser__option--problem':
									option === column.current && !!column.problem,
							}"
							:tabindex="option === focusable(column) ? 0 : -1"
							class="tower-browser__option"
							role="option"
							@click="choose(index, option)"
							@keydown="onKeydown($event, index, option)"
						>
							<q-icon
								:name="
									option === column.current
										? column.problem
											? 'sym_o_error'
											: 'sym_o_check'
										: ''
								"
								class="tower-browser__check"
								size="1rem"
							/>
							<span>{{ valueText(option) }}</span>
						</li>
						<li
							v-if="shownOptions(column).length === 0"
							class="tower-browser__none"
							role="presentation"
						>
							No matching values.
						</li>
					</ul>
				</section>
			</div>

			<div class="tower-browser__foot">
				<div class="tower-browser__summary">
					<div class="tower-browser__summary-label">Selected path</div>
					<div class="tower-browser__summary-path">
						{{ pathText(segments) || 'Nothing selected' }}
					</div>
					<div class="tower-browser__kind">{{ kindText }}</div>
					<ul v-if="problems.length > 0" class="tower-browser__problems">
						<li v-for="problem of problems" :key="problem">
							<q-icon
								class="tower-browser__error"
								name="sym_o_error"
								size="1rem"
							/>
							{{ problem }}
						</li>
					</ul>
				</div>
				<div class="tower-browser__actions">
					<span
						v-if="confirmation.reason"
						:id="`${id}-reason`"
						class="tower-browser__reason"
					>
						{{ confirmation.reason }}
					</span>
					<q-btn v-close-popup flat label="Cancel" no-caps />
					<q-btn
						:aria-describedby="confirmation.reason ? `${id}-reason` : undefined"
						:disable="!!confirmation.reason"
						:label="confirmation.label"
						class="tw:bg-action"
						flat
						no-caps
						@click="apply"
					/>
				</div>
			</div>
			<div class="tw:sr-only" role="status">{{ announcement }}</div>
		</q-card>
	</q-dialog>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import { towerAxios } from 'boot/axios';
import { basesStore } from 'stores/bases';
import { configurationModelsStore } from 'stores/configurationModels';
import { Base } from 'components/bases/base';
import {
	applicableBases,
	EMPTY,
	emptySelection,
	isValid,
	kindOf,
	optionsAt,
	PathContext,
	PathKind,
	PathSegment,
	PathSelection,
	pathText,
	segmentsOf,
	truncated,
	valueText,
	withValue,
} from 'components/navigator/configurationPath';

export interface BrowserConfirmation {
	label: string;
	// Why the selection cannot be applied; none when it can
	reason?: string | undefined;
}

interface Column {
	base: Base;
	options: Array<string>;
	current: string | undefined;
	problem: string | undefined;
}

const FILTER_FROM = 10;

const props = defineProps<{
	modelValue: boolean;
	// The path the draft starts from
	selection: PathSelection;
	// What applying does on this page, or why it cannot be done
	confirmationOf: (
		segments: Array<PathSegment>,
		kind: PathKind,
		valid: boolean,
	) => BrowserConfirmation;
}>();

const emit = defineEmits<{
	'update:modelValue': [value: boolean];
	apply: [selection: PathSelection];
}>();

const baseSt = basesStore();
const modelsSt = configurationModelsStore();
const id = useId();

const context = computed<PathContext>(() => ({
	bases: baseSt.getBases,
	models: modelsSt.byBase,
}));

const draft = ref<PathSelection>(emptySelection());
const filters = ref<Record<string, string>>({});
const workspace = ref<HTMLElement | null>(null);

const segments = computed(() => segmentsOf(draft.value, context.value));
const kind = computed(() => kindOf(segments.value, context.value));
const valid = computed(() => isValid(segments.value));
const problems = computed(() =>
	segments.value.map((el) => el.problem).filter((el): el is string => !!el),
);

// The bases of the path, and the next one, which can be added
const columns = computed<Array<Column>>(() =>
	applicableBases(context.value, draft.value.values)
		.slice(0, segments.value.length + 1)
		.map((base, index) => {
			const segment = segments.value[index];
			const options = optionsAt(
				context.value,
				base.name,
				segments.value.slice(0, index),
			);
			if (segment && !options.includes(segment.name)) {
				options.push(segment.name);
			}
			return {
				base,
				options,
				current: segment?.name,
				problem: segment?.problem,
			};
		}),
);

const kindText = computed(() => {
	const last = segments.value[segments.value.length - 1];
	if (!last) {
		return 'Choose a value to start the path.';
	}
	if (!valid.value) {
		return 'This path cannot be used. Change the values marked in the columns.';
	}
	if (kind.value === 'configuration') {
		return 'A configuration: every base has a value.';
	}
	if (kind.value === 'constants') {
		return `The constant variables of ${last.base.name}: ${valueText(last.name)}.`;
	}
	return 'Constant variables are set at a value, not at Empty value.';
});

const confirmation = computed(() =>
	props.confirmationOf(segments.value, kind.value, valid.value),
);

const shownOptions = (column: Column) => {
	const filter = (filters.value[column.base.name] ?? '').trim().toLowerCase();
	return filter
		? column.options.filter(
				(el) =>
					el === column.current || valueText(el).toLowerCase().includes(filter),
			)
		: column.options;
};

// The option reached with Tab: the chosen one, or the first
const focusable = (column: Column) => {
	const options = shownOptions(column);
	return column.current && options.includes(column.current)
		? column.current
		: options[0];
};

const start = () => {
	draft.value = {
		values: { ...props.selection.values },
		depth: props.selection.depth,
	};
	filters.value = {};
};

const optionElement = (index: number, option?: string) => {
	const list = workspace.value?.querySelector(`[data-column="${index}"]`);
	const items = Array.from(
		list?.querySelectorAll<HTMLElement>('[role="option"]') ?? [],
	);
	return option === undefined
		? (items.find((el) => el.tabIndex === 0) ?? items[0])
		: items.find((el) => el.dataset.value === option);
};

const focusColumn = (index: number) => {
	const element = optionElement(index);
	element?.focus();
	element?.closest('section')?.scrollIntoView({
		block: 'nearest',
		inline: 'nearest',
	});
};

// The deepest value chosen, where browsing goes on
const focusCurrent = () =>
	void nextTick(() =>
		focusColumn(
			Math.max(0, Math.min(segments.value.length, columns.value.length) - 1),
		),
	);

const announcement = ref('');

const choose = (index: number, option: string) => {
	const base = columns.value[index]?.base.name;
	if (!base) {
		return;
	}
	draft.value = withValue(draft.value, context.value, base, option);
	announcement.value = `${base}: ${valueText(option)}. ${kindText.value}`;
	void nextTick(() => {
		optionElement(index, option)?.focus();
		// The column added after it comes into view
		workspace.value?.lastElementChild?.scrollIntoView({
			block: 'nearest',
			inline: 'nearest',
		});
	});
};

const endAt = (index: number) => {
	draft.value = truncated(draft.value, context.value, index + 1);
	announcement.value = `The path ends at ${columns.value[index]?.base.name}. ${kindText.value}`;
	void nextTick(() => focusColumn(index));
};

const onKeydown = (event: KeyboardEvent, index: number, option: string) => {
	const column = columns.value[index];
	if (!column) {
		return;
	}
	const options = shownOptions(column);
	const at = options.indexOf(option);
	let next: string | undefined;
	switch (event.key) {
		case 'ArrowDown':
			next = options[Math.min(options.length - 1, at + 1)];
			break;
		case 'ArrowUp':
			next = options[Math.max(0, at - 1)];
			break;
		case 'Home':
			next = options[0];
			break;
		case 'End':
			next = options[options.length - 1];
			break;
		case 'ArrowRight':
			if (index + 1 < columns.value.length) {
				event.preventDefault();
				focusColumn(index + 1);
			}
			return;
		case 'ArrowLeft':
			if (index > 0) {
				event.preventDefault();
				focusColumn(index - 1);
			}
			return;
		case 'Enter':
		case ' ':
			event.preventDefault();
			choose(index, option);
			return;
		default:
			return;
	}
	event.preventDefault();
	if (next !== undefined) {
		optionElement(index, next)?.focus();
	}
};

const apply = () => {
	if (confirmation.value.reason) {
		return;
	}
	emit('apply', draft.value);
	emit('update:modelValue', false);
};

// Values loaded while it is open: the draft is shown with them
watch(
	() => modelsSt.loaded,
	(loaded) => {
		if (loaded && props.modelValue) {
			focusCurrent();
		}
	},
);
</script>
