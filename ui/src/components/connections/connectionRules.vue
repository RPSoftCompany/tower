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
	<!-- The rules of a connection, with how Tower picks a connection -->
	<settings-section
		:description="description"
		:title="title ?? 'Configuration rules'"
	>
		<template #actions>
			<q-btn
				:label="addLabel ?? 'Add rule'"
				class="tw:bg-action"
				flat
				icon="sym_o_add"
				no-caps
				@click="list?.add()"
			/>
		</template>
		<div class="tower-token-assignments__count">
			{{ (countOf ?? rulesText)(rules.filter((el) => !el.removed).length) }}
		</div>
		<configuration-rules
			ref="list"
			v-bind="itemOptions"
			:bases="bases"
			:models="models"
			:rules="rules"
			@update:rules="emit('update:rules', $event)"
		>
			<template v-for="name in forwarded" #[name]="scope" :key="name">
				<slot :name="name" v-bind="scope ?? {}" />
			</template>
		</configuration-rules>
		<div class="tower-rule__behaviour">
			<q-icon name="sym_o_info" size="1rem" />
			<div>
				<div class="tw:font-medium">Matching behaviour</div>
				<slot name="behaviour">
					Any value matches every value of a base, also none; Empty value only
					matches configurations without a value for it. When rules of several
					connections match a configuration, Tower reads its
					{{ variables }} variables through the first matching connection in
					this list, and does not try the others. Review the scope before saving
					a rule.
				</slot>
			</div>
		</div>
	</settings-section>
</template>

<script lang="ts" setup>
import { computed, Ref, ref, useSlots } from 'vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import ConfigurationRules from 'components/connections/configurationRules.vue';
import { Rule, RuleItem } from 'components/connections/configurationRules';
import { rulesText } from 'components/connections/useRuleConnections';

defineProps<{
	rules: Array<Rule>;
	bases: Array<{ name: string; icon?: string }>;
	models: Map<string, Array<string>>;
	description: string;
	// The variable type, as configurations name it
	variables?: string | undefined;
	title?: string | undefined;
	addLabel?: string | undefined;
	countOf?: ((count: number) => string) | undefined;
	// How the items look and behave (see configurationRules.vue)
	itemOptions?: Record<string, unknown> | undefined;
}>();

// The slots of the items: title, editor, match and empty
const slots = useSlots();
const forwarded = computed(() =>
	['title', 'editor', 'match', 'empty'].filter((name) => !!slots[name]),
);

const emit = defineEmits(['update:rules']);

const list: Ref<InstanceType<typeof ConfigurationRules> | null> = ref(null);

defineExpose({
	reset: (items: Array<RuleItem>): Array<Rule> =>
		list.value?.reset(items) ?? [],
	expand: (keys: Array<string>) => list.value?.expand(keys),
	add: () => list.value?.add(),
});
</script>
