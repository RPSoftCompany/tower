<template>
	<div
		class="prototype-row"
		:data-row-id="row.id"
		:tabindex="-1"
		:aria-label="row.name"
	>
		<constant-variable-row
			v-if="constants"
			:grid="2"
			:name="row.name"
			:row-id="row.name"
			:type="row.type"
			:value="row.value"
			:value-key="row.valueKey"
			:source="row.source"
			:forced="row.forced"
			:add-if-absent="row.addIfAbsent"
			@update:type="change('type', $event)"
			@update:value="change('value', $event)"
			@update:value-key="change('valueKey', $event)"
			@update:forced="change('forced', $event)"
			@update:add-if-absent="change('addIfAbsent', $event)"
			@remove-variable="emit('remove', row)"
		/>
		<configuration-variable-row
			v-else
			:grid="2"
			:name="row.name"
			:row-id="row.name"
			:type="row.type"
			:value="row.value"
			:value-key="row.valueKey"
			:source="row.source"
			:error="row.id === 0 && row.value === '' ? 'Enter a value' : ''"
			:allow-delete="true"
			@update:type="change('type', $event)"
			@update:value="change('value', $event)"
			@update:value-key="change('valueKey', $event)"
			@remove-variable="emit('remove', row)"
		/>
	</div>
</template>

<script lang="ts" setup>
import ConfigurationVariableRow from '../../src/components/configuration/configurationVariableRow.vue';
import ConstantVariableRow from '../../src/components/constantVariables/constantVariableRow.vue';
import type { Draft } from './rows';

const props = defineProps<{ row: Draft; constants: boolean }>();
const emit = defineEmits<{
	update: [row: Draft, patch: Partial<Draft>];
	remove: [row: Draft];
}>();

function change<
	K extends 'type' | 'value' | 'valueKey' | 'forced' | 'addIfAbsent',
>(key: K, value: Draft[K]) {
	emit('update', props.row, { [key]: value });
}
</script>
