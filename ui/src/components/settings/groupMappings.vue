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
	<!-- Which external groups give their members a Tower group. Every change is
	     saved by its own dialog, not with the permissions of the group. -->
	<settings-section
		description="Members of these external groups join this group when they sign in. Changes here are saved immediately, separately from Save changes and Discard."
		icon="sym_o_link"
		title="External group mappings"
	>
		<template v-if="group && !registry.error.value" #actions>
			<q-btn
				ref="addButton"
				:disable="
					registry.loading.value || registry.providers.value.length === 0
				"
				class="tower-btn-secondary"
				flat
				icon="sym_o_add"
				label="Add mapping"
				no-caps
				@click="edit()"
			/>
		</template>

		<p v-if="!group" class="tower-settings-note">
			Save the group first, then map external groups to it.
		</p>
		<empty-state
			v-else-if="registry.error.value"
			error
			icon="sym_o_cloud_off"
			title="The mappings could not be loaded."
		>
			<q-btn
				class="tower-btn-secondary"
				flat
				label="Retry"
				no-caps
				@click="registry.load()"
			/>
		</empty-state>
		<p
			v-else-if="registry.loading.value && mine.length === 0"
			class="tower-settings-note"
			role="status"
		>
			Loading mappings…
		</p>
		<p v-else-if="mine.length === 0" class="tower-settings-note">
			{{
				registry.providers.value.length === 0
					? 'No external groups are mapped. Mappings need a Microsoft Entra ID or OpenID Connect provider: add one in Authentication.'
					: 'No external groups are mapped to this group.'
			}}
		</p>
		<ul v-else aria-label="External group mappings" class="tower-mappings">
			<li v-for="{ mapping, provider } in mine" :key="mapping.id">
				<div class="tower-mappings__main">
					<div v-if="mapping.displayName" class="tower-action-row__title">
						{{ mapping.displayName }}
					</div>
					<div class="tower-mono tower-mappings__id">
						{{ mapping.externalId }}
					</div>
					<div class="tower-action-row__description">
						{{ provider?.name }} ·
						{{ provider && providerTypes[provider.type].label }}
					</div>
					<div v-if="inactive(provider)" class="tower-action-row__description">
						{{ inactive(provider) }}
					</div>
				</div>
				<div class="tower-action-row__action">
					<q-btn
						:aria-label="`Edit mapping of ${nameOf(mapping)}`"
						class="tower-btn-secondary"
						flat
						label="Edit"
						no-caps
						@click="edit(mapping)"
					/>
					<q-btn
						:aria-label="`Remove mapping of ${nameOf(mapping)}`"
						class="tower-btn-destructive"
						flat
						label="Remove"
						no-caps
						@click="remove(mapping)"
					/>
				</div>
			</li>
		</ul>

		<!-- Add or edit -->
		<q-dialog v-model="editing" :persistent="busy" aria-labelledby="map-group">
			<q-card class="tw:w-120 tw:max-w-full">
				<form @submit.prevent="save">
					<q-card-section class="tower-connection-fields">
						<h2 id="map-group" class="text-h6">
							{{ original ? 'Edit mapping' : 'Add mapping' }}
						</h2>
						<div>
							Tower group <strong>{{ group?.name }}</strong>
						</div>
						<div v-if="problem" class="tower-inline-warning" role="alert">
							<q-icon aria-hidden="true" name="sym_o_warning" size="1rem" />
							<span>{{ problem }}</span>
						</div>
						<field-help :text="original ? undefined : inactive(provider)">
							<template #default="{ describedBy }">
								<q-select
									v-model="form.providerId"
									:aria-describedby="describedBy"
									:options="providerOptions"
									:readonly="!!original"
									aria-required="true"
									emit-value
									hide-bottom-space
									label="Authentication provider"
									map-options
									outlined
									stack-label
								/>
							</template>
						</field-help>
						<entra-group-search
							v-if="editing && provider?.type === 'entra'"
							:key="`${provider.id}:${provider.revision}`"
							:provider-id="provider.id"
							@select="chooseGroup"
						/>
						<field-help
							:text="
								provider?.type === 'entra'
									? 'The Object ID of the group in Microsoft Entra ID, in GUID format.'
									: 'Exactly as the provider sends it in the membership claim. Upper and lower case matter.'
							"
						>
							<template #default="{ describedBy }">
								<q-input
									ref="identifierInput"
									v-model="form.externalId"
									:aria-describedby="describedBy"
									:error="!!idError && touched"
									:error-message="idError"
									aria-required="true"
									autocomplete="off"
									autogrow
									class="tower-mono-input"
									hide-bottom-space
									label="External group identifier"
									outlined
									spellcheck="false"
									stack-label
									@blur="touched = !!form.externalId"
									@keydown.enter.prevent="save"
								/>
							</template>
						</field-help>
						<field-help
							text="Helps you recognize the group. Access depends only on the identifier."
						>
							<template #default="{ describedBy }">
								<q-input
									v-model="form.displayName"
									:aria-describedby="describedBy"
									hide-bottom-space
									label="Descriptive name (optional)"
									outlined
									stack-label
								/>
							</template>
						</field-help>
						<div aria-live="polite" class="tower-action-row__description">
							{{ consequence }}
						</div>
						<div
							v-if="group?.roles.includes('admin')"
							class="tower-inline-warning"
							role="note"
						>
							<q-icon aria-hidden="true" name="sym_o_warning" size="1rem" />
							<span
								>This group grants Administrator: every member of the external
								group gets every permission.</span
							>
						</div>
					</q-card-section>
					<q-card-actions align="right">
						<q-btn v-close-popup :disable="busy" flat label="Cancel" no-caps />
						<q-btn
							:disable="!changed"
							:loading="busy"
							class="tw:bg-action"
							flat
							label="Save mapping"
							no-caps
							type="submit"
						/>
					</q-card-actions>
				</form>
			</q-card>
		</q-dialog>

		<q-dialog
			v-model="removing"
			:persistent="busy"
			aria-labelledby="unmap-group"
		>
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section class="tower-connection-fields">
					<h2 id="unmap-group" class="text-h6">Remove this mapping?</h2>
					<div class="tower-mono tower-mappings__id">
						{{ original?.externalId }}
					</div>
					<div>
						Users who are in {{ group?.name }} only through this mapping lose
						its permissions from their next request, also in open sessions. The
						group and its permissions stay. The mapping is removed immediately.
					</div>
					<div v-if="problem" class="tower-inline-warning" role="alert">
						<q-icon aria-hidden="true" name="sym_o_warning" size="1rem" />
						<span>{{ problem }}</span>
					</div>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup :disable="busy" flat label="Cancel" no-caps />
					<q-btn
						:disable="!exists"
						:loading="busy"
						class="tower-btn-destructive"
						flat
						label="Remove mapping"
						no-caps
						@click="send('removeMapping')"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
	</settings-section>
</template>

<script lang="ts" setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useQuasar, type QBtn, type QInput } from 'quasar';
import { isAxiosError } from 'axios';
import { towerAxios } from 'boot/axios';
import type { Group } from 'pages/settings/types/group';
import EmptyState from 'components/basic/emptyState.vue';
import FieldHelp from 'components/basic/fieldHelp.vue';
import SettingsSection from './settingsSection.vue';
import EntraGroupSearch from './entraGroupSearch.vue';
import { guid, providerApi, providerTypes } from './providers';
import type { Mapping, MappingProvider, Mappings } from './useMappings';

const { group, registry } = defineProps<{
	// As saved; null while it is being added
	group: Group | null;
	registry: Mappings;
}>();

const $q = useQuasar();
const addButton = ref<QBtn>();
const identifierInput = ref<QInput>();
const editing = ref(false);
const removing = ref(false);
const busy = ref(false);
const touched = ref(false);
const problem = ref('');
const original = ref<Mapping>();
const form = reactive({ providerId: '', externalId: '', displayName: '' });

const nameOf = (mapping: Mapping) => mapping.displayName || mapping.externalId;
const providerOf = (id: string) =>
	registry.providers.value.find((el) => el.id === id);
const mine = computed(() =>
	registry.mappings.value
		.filter((el) => el.groupId === group?._id)
		.map((mapping) => ({ mapping, provider: providerOf(mapping.providerId) }))
		.sort((a, b) => nameOf(a.mapping).localeCompare(nameOf(b.mapping))),
);
const provider = computed(() => providerOf(form.providerId));
const providerOptions = computed(() =>
	registry.providers.value.map((el) => ({
		value: el.id,
		label: `${el.name} (${providerTypes[el.type].label})`,
	})),
);

// Why a provider's mappings grant nothing now
const inactive = (p?: MappingProvider) =>
	!p
		? undefined
		: !p.enabled
			? 'Grants nothing while the provider is disabled.'
			: !p.policy
				? 'Grants nothing until external group membership is turned on in Authentication.'
				: undefined;

// As Tower saves it: Entra identifiers do not depend on case
const normalized = (value: string, p?: MappingProvider) =>
	p?.type === 'entra' ? value.trim().toLowerCase() : value.trim();
const externalId = computed(() => normalized(form.externalId, provider.value));
const duplicate = () =>
	registry.mappings.value.some(
		(el) =>
			el.id !== original.value?.id &&
			el.providerId === form.providerId &&
			el.groupId === group?._id &&
			el.externalId === externalId.value,
	);
const idError = computed(() => {
	if (!externalId.value) return 'Enter the identifier of the external group.';
	if (provider.value?.type === 'entra' && !guid.test(externalId.value))
		return 'Enter the Object ID in GUID format.';
	if (/[\u0000-\u001f]/.test(externalId.value))
		return 'Enter the identifier on one line, without control characters.';
	return duplicate()
		? 'This external group is already mapped to this Tower group.'
		: '';
});
const exists = computed(
	() =>
		!original.value ||
		registry.mappings.value.some((el) => el.id === original.value?.id),
);
const reassigned = computed(
	() => !!original.value && original.value.externalId !== externalId.value,
);
const changed = computed(
	() =>
		exists.value &&
		(!original.value ||
			reassigned.value ||
			(original.value.displayName ?? '') !== form.displayName.trim()),
);
const consequence = computed(() => {
	if (!original.value)
		return 'Members of the external group get this access at their next sign-in. A pending authentication test of the provider has to be repeated.';
	if (reassigned.value)
		return 'Access changes: members of the previous external group lose this access from their next request, and members of the new one get it at their next sign-in. A pending authentication test of the provider has to be repeated.';
	return 'A new descriptive name does not change access. A pending authentication test of the provider has to be repeated.';
});

const open = (mapping?: Mapping) => {
	original.value = mapping;
	problem.value = '';
	touched.value = false;
	form.providerId =
		mapping?.providerId ?? registry.providers.value[0]?.id ?? '';
	form.externalId = mapping?.externalId ?? '';
	form.displayName = mapping?.displayName ?? '';
};
const edit = (mapping?: Mapping) => {
	open(mapping);
	editing.value = true;
};
const remove = (mapping: Mapping) => {
	open(mapping);
	removing.value = true;
};
const chooseGroup = ({
	id,
	displayName,
}: {
	id: string;
	displayName: string;
}) => {
	form.externalId = id;
	form.displayName = displayName;
	touched.value = true;
	identifierInput.value?.focus();
};
const save = () => {
	touched.value = true;
	if (changed.value && !idError.value) void send('mapping');
};

const send = async (action: 'mapping' | 'removeMapping') => {
	const target = group?._id;
	if (busy.value || !target) return;
	busy.value = true;
	problem.value = '';
	const { providerId } = form;
	const id = original.value?.id;
	const displayName = form.displayName.trim();
	const sent = externalId.value;
	try {
		await towerAxios.post(`${providerApi}/${providerId}/${action}`, {
			revision: providerOf(providerId)?.revision,
			...(id ? { mappingId: id } : {}),
			...(action === 'mapping'
				? {
						externalId: sent,
						groupId: target,
						...(displayName ? { displayName } : {}),
					}
				: {}),
		});
		editing.value = false;
		removing.value = false;
		await registry.load();
		$q.notify({
			color: 'positive',
			position: 'top',
			message: action === 'mapping' ? 'Mapping saved' : 'Mapping removed',
		});
		// The button of a removed mapping is gone
		if (action === 'removeMapping') {
			await nextTick();
			addButton.value?.$el.focus();
		}
	} catch (error) {
		const status = isAxiosError(error) ? error.response?.status : 0;
		if (status === 403) {
			problem.value = 'You need administrator permission to change mappings.';
			return;
		}
		// What is saved now decides: the same status means several things
		await registry.load();
		problem.value = registry.error.value
			? 'Tower could not confirm the change. Check the connection, then look at the mappings before trying again.'
			: !exists.value
				? 'This mapping was removed in the meantime. Close this dialog and check the mappings.'
				: action === 'mapping' && duplicate()
					? 'This external group is already mapped to this Tower group.'
					: status === 409
						? 'The provider or its mappings changed in the meantime. The latest are loaded: check your change and save again.'
						: status === 400
							? 'Tower refused the mapping. Check the identifier, and that the group and the provider still exist.'
							: 'The change was not saved. Try again.';
	} finally {
		busy.value = false;
	}
};

// A dialog belongs to the group it was opened for
watch(
	() => group?._id,
	() => {
		editing.value = false;
		removing.value = false;
	},
);
</script>

<style lang="scss" scoped>
.tower-mappings {
	margin: 0;
	padding: 0;
	list-style: none;

	li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 0.75rem;
		align-items: center;
		padding: 0.75rem 0;
		border-top: 1px solid var(--tower-border);
	}
}

.tower-mappings__main {
	flex: 1 1 16rem;
	min-width: 0;
	overflow-wrap: anywhere;
}

.tower-mappings__id {
	overflow-wrap: anywhere;
}
</style>
