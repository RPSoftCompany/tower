<!--
  - Copyright RPSoft 2019,2023. All Rights Reserved.
  - This file is part of RPSoft Tower.
  -
  - Tower is free software: you can redistribute it and/or modify
  - it under the terms of the GNU General Public License as published by
  - the Free Software Foundation; either version 3 of the License, or
  - (at your option) any later version.
  -
  - Tower is distributed in the hope that it will be useful,
  - but WITHOUT ANY WARRANTY; without even the implied warranty of
  - MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  - GNU General Public License for more details.
  -
  - You should have received a copy of the GNU General Public License
  - along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
  -->

<template>
	<div class="tower-rule" role="group" :aria-label="`Rule ${position}`">
		<div class="tower-rule__body">
			<div class="tower-rule__line">
				<span class="tower-rule__word">Variables whose</span>
				<q-select
					v-model="localTargetType"
					:disable="readOnly"
					:options="targetTypeOptions"
					aria-label="Variables are chosen by their"
					class="tower-rule__choice"
					dense
					emit-value
					map-options
					options-dense
				/>
				<q-select
					v-model="localTargetRegEx"
					:disable="readOnly"
					:options="matchOptions"
					:aria-label="`How the variable ${localTargetType} is compared`"
					class="tower-rule__choice tower-rule__choice--wide"
					dense
					emit-value
					map-options
					options-dense
				/>
				<q-input
					ref="targetValueInput"
					v-model="localTargetValue"
					:disable="readOnly"
					:aria-label="`Variable ${localTargetType}`"
					:error="(touched.target || !!revealErrors) && !localTargetValue"
					:aria-describedby="helpId"
					class="tw:flex-1 tw:min-w-32 tower-mono-input"
					dense
					hide-bottom-space
					@blur="touched.target = true"
					@update:model-value="touched.target = true"
				/>
			</div>
			<div class="tower-rule__line">
				<span class="tower-rule__word">must have a</span>
				<q-select
					v-model="localConditionType"
					:disable="readOnly"
					:options="conditionTypeOptions"
					aria-label="What is checked"
					class="tower-rule__choice"
					dense
					emit-value
					map-options
					options-dense
				/>
				<q-select
					v-model="localConditionRegEx"
					:disable="readOnly"
					:options="thatOptions"
					:aria-label="`How the ${localConditionType} is compared`"
					class="tower-rule__choice tower-rule__choice--wide"
					dense
					emit-value
					map-options
					options-dense
				/>
				<q-input
					v-model="localConditionValue"
					:disable="readOnly"
					:aria-label="`Required ${localConditionType}`"
					:error="(touched.condition || !!revealErrors) && !localConditionValue"
					:aria-describedby="helpId"
					class="tw:flex-1 tw:min-w-32 tower-mono-input"
					dense
					hide-bottom-space
					@blur="touched.condition = true"
					@update:model-value="touched.condition = true"
				/>
			</div>
			<div class="tower-rule__line">
				<span class="tower-rule__word">otherwise show</span>
				<q-input
					v-model="localError"
					:disable="readOnly"
					:error="(touched.error || !!revealErrors) && !localError"
					aria-label="Error message"
					class="tw:flex-1"
					dense
					hide-bottom-space
					:aria-describedby="helpId"
					@blur="touched.error = true"
					@update:model-value="touched.error = true"
				/>
			</div>
			<p v-if="!readOnly" :id="helpId" class="tower-field-help tw:m-0">
				Example: variables whose {{ localTargetType }}
				{{ localTargetRegEx ? 'matches' : 'is' }}
				<code>{{ example(localTargetType, localTargetRegEx) }}</code> must have
				a {{ localConditionType }}
				{{ localConditionRegEx ? 'that matches' : 'of' }}
				<code>{{ example(localConditionType, localConditionRegEx) }}</code>,
				otherwise show <code>Port must be a number</code>.
			</p>
		</div>
		<q-btn
			v-if="!readOnly"
			aria-label="Remove rule"
			class="tw:self-start"
			flat
			icon="sym_o_delete"
			padding="xs"
			@click="emit('deleteClicked', props.id)"
		>
			<q-tooltip :delay="500">Remove rule</q-tooltip>
		</q-btn>
	</div>
</template>

<script lang="ts" setup>
/**
 * One rule of a configuration model, written as a sentence:
 * "Variables whose <name|type> <is|matches> X must have a <value|type> that
 * <is|matches> Y, otherwise show <error>".
 */
import {
	ConfigurationModelRuleConditionType,
	ConfigurationModelRuleTargetType,
} from 'components/configurationModel/configurationModel';
import { computed, reactive, Ref, ref, useId } from 'vue';
import { QInput } from 'quasar';

//====================================================
// Props
//====================================================
const props = defineProps<{
	id?: string;
	position?: number;
	targetType: ConfigurationModelRuleTargetType;
	targetValue: string;
	targetRegEx: boolean;
	conditionValue: string;
	conditionType: ConfigurationModelRuleConditionType;
	conditionRegEx: boolean;
	error: string;
	readOnly?: boolean;
	// Show empty fields as errors before they are touched
	revealErrors?: boolean;
}>();

//====================================================
// Emits
//====================================================
const emit = defineEmits([
	'update:targetType',
	'update:targetValue',
	'update:targetRegEx',
	'update:conditionType',
	'update:conditionValue',
	'update:conditionRegEx',
	'update:error',
	'deleteClicked',
]);

//====================================================
// Data
//====================================================
const targetValueInput: Ref<QInput | null> = ref(null);

// Empty fields are marked only after the user has left them once
const touched = reactive({ target: false, condition: false, error: false });

const targetTypeOptions = [
	{ label: 'name', value: ConfigurationModelRuleTargetType.NAME },
	{ label: 'type', value: ConfigurationModelRuleTargetType.TYPE },
];

const conditionTypeOptions = [
	{ label: 'value', value: ConfigurationModelRuleConditionType.VALUE },
	{ label: 'type', value: ConfigurationModelRuleConditionType.TYPE },
];

const matchOptions = [
	{ label: 'is', value: false },
	{ label: 'matches', value: true },
];

const thatOptions = [
	{ label: 'that is', value: false },
	{ label: 'that matches', value: true },
];

//====================================================
// Computed
//====================================================
const localTargetType = computed({
	get: () => props.targetType,
	set: (value) => emit('update:targetType', value),
});

const localTargetValue = computed({
	get: () => props.targetValue,
	set: (value) => emit('update:targetValue', value),
});

const localTargetRegEx = computed({
	get: () => !!props.targetRegEx,
	set: (value) => emit('update:targetRegEx', value),
});

const localConditionType = computed({
	get: () => props.conditionType,
	set: (value) => emit('update:conditionType', value),
});

const localConditionValue = computed({
	get: () => props.conditionValue,
	set: (value) => emit('update:conditionValue', value),
});

const localConditionRegEx = computed({
	get: () => !!props.conditionRegEx,
	set: (value) => emit('update:conditionRegEx', value),
});

const localError = computed({
	get: () => props.error,
	set: (value) => emit('update:error', value),
});

//====================================================
// Methods
//====================================================
/**
 * An example value for a field of the rule
 */
const example = (what: string, regEx: boolean) => {
	if (regEx) {
		return what === 'name' ? '^app\\.' : '^\\d+$';
	}

	if (what === 'type') {
		return 'number';
	}

	return what === 'name' ? 'app.port' : '8080';
};

const helpId = `tower-rule-help-${useId()}`;

/**
 * Moves the focus to the first field, used right after the rule is added
 */
const focus = () => {
	targetValueInput.value?.focus();
};

//====================================================
// Expose
//====================================================
defineExpose({
	focus,
});
</script>
