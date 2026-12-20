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
	<!-- How a provider's groups become Tower group memberships. Which groups
	     they are is decided in Groups. -->
	<settings-section
		v-if="social(p.type)"
		title="External group membership"
		:description="`Not available for ${providerTypes[p.type].label}. Assign Tower groups to these users in Users.`"
	/>
	<settings-section
		v-else
		title="External group membership"
		description="Resolved at each sign-in, never in between. Open sessions keep what was verified when they started."
	>
		<q-toggle
			v-model="form.membership"
			label="Grant Tower groups from external groups"
		/>
		<template v-if="form.membership">
			<template v-if="p.type === 'oidc'">
				<field-help>
					<template #default="{ describedBy }">
						<q-select
							v-model="form.source"
							:aria-describedby="describedBy"
							:options="sources"
							emit-value
							hide-bottom-space
							label="Group resolution method"
							map-options
							outlined
							stack-label
						/>
					</template>
					<template #help>{{
						form.source === 'userinfo'
							? 'Tower asks the UserInfo endpoint. The issuer must publish it at an origin approved in TOWER_IDP_TRUST. Needs a client secret.'
							: 'Tower reads the signed ID token. Configure the issuer to include the groups in it.'
					}}</template>
				</field-help>
				<field-help
					text="Must contain a list of group identifiers. Without it, sign-in is refused."
				>
					<template #default="{ describedBy }">
						<q-input
							v-model="form.claim"
							:aria-describedby="describedBy"
							aria-required="true"
							hide-bottom-space
							label="Membership claim"
							outlined
							stack-label
						/>
					</template>
				</field-help>
				<field-help
					text="Only if the issuer needs another scope to return the groups."
				>
					<template #default="{ describedBy }">
						<q-input
							v-model="form.scope"
							:aria-describedby="describedBy"
							hide-bottom-space
							label="Additional scope (optional)"
							outlined
							stack-label
						/>
					</template>
				</field-help>
			</template>
			<div v-else>
				<div class="tower-membership__label">Group resolution method</div>
				<div>Microsoft Graph</div>
				<p class="tower-settings-note">
					Tower asks Graph which mapped groups the user belongs to, directly or
					through nested groups. Group claims in tokens are not used. Grant the
					registration the delegated <code>User.Read</code> permission. Graph
					can leave out hidden groups without an error.
				</p>
			</div>

			<fieldset class="tower-membership__policy">
				<legend class="tower-membership__label">Membership policy</legend>
				<label v-for="option in policies" :key="option.value">
					<input
						v-model="form.policy"
						:aria-describedby="`${uid}-${option.value}`"
						:name="uid"
						:value="option.value"
						class="tower-checkbox"
						type="radio"
					/>
					<span>
						<span class="tower-action-row__title">{{
							policyLabels[option.value]
						}}</span>
						<span
							:id="`${uid}-${option.value}`"
							class="tower-action-row__description tw:block"
							>{{ option.text }}</span
						>
					</span>
				</label>
			</fieldset>
		</template>

		<div
			v-if="form.membership || mine.length > 0"
			class="tower-membership__summary"
		>
			<div class="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
				<div class="tw:flex-1 tw:min-w-0">
					<div class="tower-action-row__title">Group mappings</div>
					<div class="tower-action-row__description">
						{{ summary }}
					</div>
				</div>
				<q-btn
					v-if="registry.error.value"
					class="tower-btn-secondary"
					flat
					label="Retry"
					no-caps
					@click="registry.load()"
				/>
				<q-btn
					v-if="p.revision"
					:to="{ name: 'Groups' }"
					class="tower-btn-secondary"
					flat
					label="Manage in Groups"
					no-caps
				/>
			</div>
			<ul v-if="groups.length > 0" aria-label="Mapped Tower groups">
				<li v-for="group in groups" :key="group.id">
					<router-link
						:to="{ name: 'Groups', query: { group: group.id } }"
						class="tower-link"
						>{{ group.name }}</router-link
					>
					<span class="tower-action-row__description">{{
						count(group.count, 'external group')
					}}</span>
				</li>
			</ul>
			<template v-if="orphans.length > 0">
				<div class="tower-inline-warning" role="note">
					<q-icon aria-hidden="true" name="sym_o_warning" size="1rem" />
					<span
						>These mappings grant no permissions: their Tower group was deleted.
						A new group with the same name does not restore them.</span
					>
				</div>
				<ul aria-label="Mappings of deleted Tower groups">
					<li v-for="mapping in orphans" :key="mapping.id">
						<span class="tw:flex-1 tw:min-w-0">
							<span v-if="mapping.displayName" class="tw:block">{{
								mapping.displayName
							}}</span>
							<span class="tower-mono">{{ mapping.externalId }}</span>
						</span>
						<q-btn
							:aria-label="`Remove mapping of ${mapping.displayName || mapping.externalId}`"
							:disable="busy"
							class="tower-btn-destructive"
							flat
							label="Remove"
							no-caps
							@click="removing = mapping"
						/>
					</li>
				</ul>
			</template>
		</div>
		<p v-if="steps" class="tower-settings-note">{{ steps }}</p>

		<q-dialog
			:model-value="!!removing"
			aria-labelledby="remove-orphan"
			@update:model-value="removing = undefined"
		>
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section>
					<h2 id="remove-orphan" class="text-h6">Remove this mapping?</h2>
					<p class="tower-mono tw:break-all">{{ removing?.externalId }}</p>
					It grants nothing, so nobody loses access. It is removed immediately
					and a pending authentication test has to be repeated.
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" no-caps />
					<q-btn
						v-close-popup
						class="tower-btn-destructive"
						flat
						label="Remove mapping"
						no-caps
						@click="emit('remove', removing!)"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
	</settings-section>
</template>

<script lang="ts" setup>
import { computed, ref, useId } from 'vue';
import FieldHelp from 'components/basic/fieldHelp.vue';
import SettingsSection from './settingsSection.vue';
import type { Mapping, Mappings } from './useMappings';
import {
	policyLabels,
	providerTypes,
	social,
	type Form,
	type Registration,
} from './providers';

const { p, registry } = defineProps<{
	p: Registration;
	registry: Mappings;
	busy: boolean;
}>();
const form = defineModel<Form>({ required: true });
const emit = defineEmits<{ remove: [mapping: Mapping] }>();

const uid = `membership-${useId()}`;
const removing = ref<Mapping>();

const sources = [
	{ value: 'token', label: 'ID token claim' },
	{ value: 'userinfo', label: 'UserInfo claim' },
];
const policies = [
	{
		value: 'combined',
		text: 'Groups assigned in Tower and groups resolved at sign-in both grant permissions.',
	},
	{
		value: 'externalOnly',
		text: 'Only groups resolved at sign-in grant permissions. Groups assigned in Tower stay assigned but grant nothing.',
	},
] as const;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

const mine = computed(() =>
	registry.mappings.value.filter((el) => el.providerId === p.id),
);
const orphans = computed(() => mine.value.filter((el) => !el.groupName));
const groups = computed(() => {
	const found = new Map<string, { id: string; name: string; count: number }>();
	for (const { groupId: id, groupName: name } of mine.value) {
		if (!name) continue;
		const group = found.get(id) ?? { id, name, count: 0 };
		group.count++;
		found.set(id, group);
	}
	return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
});
const summary = computed(() => {
	if (registry.error.value) return 'The mappings could not be loaded.';
	if (registry.loading.value) return 'Loading mappings…';
	if (mine.value.length === 0)
		return 'No external groups are mapped yet, so none grant access.';
	return `${count(mine.value.length - orphans.value.length, 'external group mapping')} to ${count(groups.value.length, 'Tower group')}.`;
});
const steps = computed(() => {
	if (!form.value.membership || registry.loading.value || registry.error.value)
		return '';
	if (!p.revision)
		return 'Save this provider disabled first. Then add mappings in Groups, return here to test, and enable it.';
	return mine.value.length === 0
		? 'Add mappings in Groups before testing and enabling the provider.'
		: '';
});
</script>

<style lang="scss" scoped>
.tower-membership__label {
	padding: 0;
	color: var(--tower-text-secondary);
	font-size: var(--tower-text-label);
	font-weight: 500;
}

.tower-membership__policy {
	display: grid;
	gap: 0.625rem;
	min-width: 0;
	margin: 0;
	padding: 0;
	border: 0;

	legend {
		margin-bottom: 0.5rem;
	}

	label {
		display: flex;
		gap: 0.625rem;
		align-items: flex-start;
		cursor: pointer;
	}

	input {
		margin-top: 0.1875rem;
	}
}

.tower-membership__summary {
	display: grid;
	gap: 0.5rem;
	padding-top: 0.75rem;
	border-top: 1px solid var(--tower-border);

	ul {
		display: grid;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		align-items: center;
		overflow-wrap: anywhere;
	}
}
</style>
