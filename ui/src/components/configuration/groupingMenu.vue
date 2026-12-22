<!-- What separates the groups in the names of variables: found in them, or
     chosen by the user for this path -->
<template>
	<q-btn
		:aria-label="`Group by: ${summary}`"
		class="tower-btn-secondary"
		flat
		:label="summary"
		icon="sym_o_account_tree"
		no-caps
	>
		<q-menu
			ref="menu"
			anchor="bottom left"
			self="top left"
			@before-show="draft = custom ?? ''"
		>
			<form
				aria-label="Grouping of variables"
				class="tower-grouping"
				@submit.prevent="apply"
			>
				<p class="tower-grouping__text">
					{{
						saved !== undefined
							? `Saved for every configuration compared: “${saved}”`
							: detected === undefined
								? 'No common separator was found in the names.'
								: `Found in the names: “${detected}”`
					}}
				</p>
				<q-input
					v-model="draft"
					autocomplete="off"
					class="tower-mono-input"
					color="secondary"
					dense
					hide-bottom-space
					label="Custom separator"
					spellcheck="false"
				/>
				<p class="tower-grouping__text">
					<template v-if="temporary"
						>Used exactly as typed, for {{ subject }} only, while it lasts. The
						separators saved for its configurations do not change.</template
					>
					<template v-else
						>Used exactly as typed, for {{ subject }}, in this browser. Names of
						variables do not change.</template
					>
				</p>
				<div class="tw:flex tw:flex-wrap tw:gap-2 tw:justify-end">
					<q-btn
						v-close-popup
						:disable="custom === undefined"
						class="tower-btn-secondary"
						flat
						:label="temporary ? 'Reset' : 'Use automatic'"
						no-caps
						type="button"
						@click="emit('reset')"
					/>
					<q-btn
						:disable="draft === '' || draft === custom"
						class="tw:bg-action"
						flat
						label="Apply"
						no-caps
						type="submit"
					/>
				</div>
			</form>
		</q-menu>
	</q-btn>
</template>

<script lang="ts" setup>
import { computed, ref, useTemplateRef } from 'vue';

const props = defineProps<{
	/** Found in the names */
	detected: string | undefined;
	/** Chosen by the user, used instead */
	custom: string | undefined;
	/** Saved for all of the configurations compared, used unless one is chosen */
	saved?: string | undefined;
	/** Chosen for a comparison: nothing is saved */
	temporary?: boolean;
	/** What it is used for, such as "this configuration" */
	subject: string;
}>();

const emit = defineEmits<{ save: [separator: string]; reset: [] }>();

const draft = ref('');
const menu = useTemplateRef<{ hide(): void }>('menu');

const summary = computed(() => {
	const separator = props.custom ?? props.saved ?? props.detected;
	return separator === undefined
		? 'No groups'
		: `${props.custom !== undefined ? 'Custom' : props.saved !== undefined ? 'Saved' : 'Auto'} “${separator}”`;
});

function apply() {
	if (draft.value !== '' && draft.value !== props.custom) {
		emit('save', draft.value);
		menu.value?.hide();
	}
}
</script>
