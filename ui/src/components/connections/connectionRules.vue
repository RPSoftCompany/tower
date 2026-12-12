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
	<settings-section :description="description" title="Configuration rules">
		<template #actions>
			<q-btn
				class="tw:bg-action"
				flat
				icon="sym_o_add"
				label="Add rule"
				no-caps
				@click="list?.add()"
			/>
		</template>
		<div class="tower-token-assignments__count">
			{{ rulesText(rules.filter((el) => !el.removed).length) }}
		</div>
		<configuration-rules
			ref="list"
			:bases="bases"
			:models="models"
			:rules="rules"
			@update:rules="emit('update:rules', $event)"
		/>
		<div class="tower-rule__behaviour">
			<q-icon name="sym_o_info" size="1rem" />
			<div>
				<div class="tw:font-medium">Matching behaviour</div>
				An unselected base matches any value. When rules of several connections
				match a configuration, Tower reads its {{ variables }}
				variables through the first matching connection in this list, and does
				not try the others. Review the scope before saving a rule.
			</div>
		</div>
	</settings-section>
</template>

<script lang="ts" setup>
import { Ref, ref } from 'vue';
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
	variables: string;
}>();

const emit = defineEmits(['update:rules']);

const list: Ref<InstanceType<typeof ConfigurationRules> | null> = ref(null);

defineExpose({
	reset: (items: Array<RuleItem>): Array<Rule> =>
		list.value?.reset(items) ?? [],
});
</script>
