<!-- A value in the details of a variable. The slot says where a password can be
     shown; its value never comes here. -->
<template>
	<dd v-if="value.kind === 'password'">
		{{ value.state }}
		<div class="tower-variable-details__note"><slot /></div>
	</dd>
	<dd v-else-if="value.kind === 'none'" class="tower-variable-details__note">
		No value
	</dd>
	<dd
		v-else-if="
			value.kind === 'list' ? value.items.length === 0 : value.text === ''
		"
		class="tower-variable-details__note"
	>
		Empty
	</dd>
	<dd
		v-else-if="value.kind === 'list'"
		aria-label="Value"
		class="tower-variable-details__text"
		role="group"
		tabindex="0"
	>
		<ul>
			<li v-for="(item, index) of value.items" :key="index">
				{{ item }}
			</li>
		</ul>
	</dd>
	<dd
		v-else
		aria-label="Value"
		class="tower-variable-details__text"
		role="group"
		tabindex="0"
	>
		{{ value.text }}
	</dd>
</template>

<script lang="ts" setup>
import type { DetailsValue } from './variableDetails';

defineProps<{ value: DetailsValue }>();
</script>
