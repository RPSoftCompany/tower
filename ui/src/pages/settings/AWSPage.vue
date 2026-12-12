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
	<div class="tower-connection">
		<header class="tower-connection__header">
			<h2 class="tower-connection__title">Secrets Manager</h2>
			<p class="tower-connection__description">
				Configure the AWS Secrets Manager accounts that AWS SM variables are
				read from.
			</p>
		</header>
		<q-dialog v-model="connectionItemRemoveDialog" persistent>
			<q-card class="tw:min-w-[30%]">
				<q-card-section>
					<div class="text-h6">Remove connection item</div>
				</q-card-section>

				<q-card-section>
					Are you sure you want to remove
					<span class="tw:italic" v-if="currentConnectionItem">{{
						currentConnectionItem._name
					}}</span>
					connection item?
				</q-card-section>

				<q-card-actions align="right">
					<q-btn v-close-popup color="secondary" flat label="Cancel" />
					<q-btn
						v-close-popup
						color="negative"
						flat
						label="Yes"
						@click="removeConnectionItem"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<q-dialog v-model="connectionRemoveDialog" persistent>
			<q-card class="tw:min-w-[30%]">
				<q-card-section>
					<div class="text-h6">Remove connection</div>
				</q-card-section>

				<q-card-section>
					Are you sure you want to remove
					<span class="tw:italic" v-if="currentConnection">{{
						currentConnection.connectionName
					}}</span>
					connection?
				</q-card-section>

				<q-card-actions align="right">
					<q-btn v-close-popup color="secondary" flat label="Cancel" />
					<q-btn
						v-close-popup
						color="negative"
						flat
						label="Yes"
						@click="removeConnection"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<settings-section
			description="Each connection is an access key, with the configurations it serves."
			title="Connections"
		>
			<tower-select
				outlined
				v-model="currentConnection"
				:loading="loading"
				:options="allConnections"
				class="tw:w-full"
				label="Connection"
				option-label="connectionName"
				@update:modelValue="currentConnectionUpdated"
			>
				<template #after>
					<q-btn
						class="tower-btn-secondary"
						flat
						icon="sym_o_add"
						label="Add connection"
						no-caps
						@click="addNewConnection"
					/>
					<q-btn
						aria-label="Delete"
						v-if="
							currentConnectionClone &&
							currentConnectionClone.connectionName !== 'New connection'
						"
						flat
						padding="sm"
						@click="connectionRemoveDialog = true"
					>
						<q-icon name="sym_o_delete" />
					</q-btn>
				</template>
			</tower-select>
		</settings-section>
		<div class="tower-connection__group" v-if="currentConnectionClone">
			<div class="tw:grow">
				<settings-section
					description="Configure the region and the access key Tower signs in with."
					title="Credentials"
					><div class="tower-connection-fields">
						<tower-select
							outlined
							v-model="currentConnectionClone.region"
							:options="allRegions"
							label="Region"
							:rules="[(val) => !!val || 'Region can\'t be empty']"
						/>
						<div class="tw:grow">
							<q-input
								outlined
								v-model="currentConnectionClone.accessKeyId"
								:rules="[(val) => !!val || 'Access key ID can\'t be empty']"
								label="Access key ID"
							/>
						</div>
						<div class="tw:grow">
							<q-input
								outlined
								v-model="currentConnectionClone.secretAccessKey"
								:rules="[(val) => !!val || 'Secret key can\'t be empty']"
								:type="passwordVisible ? 'text' : 'password'"
								label="Access key secret"
								autocomplete="off"
							>
								<template #append>
									<q-btn
										:aria-label="passwordVisible ? 'Hide value' : 'Show value'"
										:icon="
											passwordVisible
												? 'sym_o_visibility_off'
												: 'sym_o_visibility'
										"
										flat
										padding="sm"
										@click="passwordVisible = !passwordVisible"
									></q-btn>
								</template>
							</q-input>
						</div>
					</div>
					<connection-test
						:key="currentConnectionClone._id ?? 'new'"
						:blocked-text="
							!currentConnectionClone.region ||
							!currentConnectionClone.accessKeyId ||
							!currentConnectionClone.secretAccessKey
								? 'Fill in the fields above to test the connection.'
								: undefined
						"
						:payload="currentConnectionClone"
						:relevant="[
							currentConnectionClone.region,
							currentConnectionClone.accessKeyId,
							currentConnectionClone.secretAccessKey,
						]"
						description="Requests a made-up secret from Secrets Manager in the region with the access key. An answer that it does not exist counts as success, so access to real secrets is not checked."
						success-text="Secrets Manager accepted the access key."
						type="AWSConnection"
					/>
				</settings-section>
				<settings-section
					description="AWS SM variables of configurations that match an item are read through this connection. An empty base model matches any value."
					title="Configurations"
					><div class="tower-connection-fields">
						<div class="tw:grow">
							<tower-select
								outlined
								v-model="currentConnectionItem"
								:options="currentConnectionClone.items"
								label="Connection items"
								option-label="_name"
							>
								<template #after>
									<q-btn
										aria-label="Add"
										flat
										padding="sm"
										@click="addConnectionItem"
									>
										<q-icon name="sym_o_add" />
									</q-btn>
									<q-btn
										aria-label="Delete"
										flat
										padding="sm"
										@click="connectionItemRemoveDialog = true"
									>
										<q-icon name="sym_o_delete" />
									</q-btn>
								</template>
							</tower-select>
						</div>
						<div
							v-if="currentConnectionItem"
							class="tw:rounded tw:mt-3 tw:pb-3 tw:px-3 tw:border tw:border-line tw:bg-subtle"
						>
							<div
								v-for="base of allBases"
								:key="base._id"
								class="tw:grow tw:py-1"
							>
								<tower-select
									outlined
									:label="base.name"
									v-model="currentConnectionItem[base.name]"
									:options="allModels.get(base.name)"
									displayAsEmpty="ANY"
									clearable
									@update:model-value="updateConnectionItemName"
								>
								</tower-select>
							</div>
						</div></div
				></settings-section>
			</div>
		</div>
		<div class="tower-connection__save" v-if="currentConnection">
			<save-panel
				:save-enabled="isDifferent"
				:has-errors="!!hasErrors"
				:error-text="hasErrors"
				@save-clicked="saveConnection"
			/>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, Ref, watch } from 'vue';
import TowerSelect from 'components/basic/towerSelect.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import ConnectionTest from 'components/connections/connectionTest.vue';
import SavePanel from 'components/basic/savePanel.vue';
import { useQuasar } from 'quasar';
import { navigationStore } from 'stores/navigation';
import { towerAxios } from 'boot/axios';
import { cloneDeep, isEqual } from 'lodash';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import { basesStore } from 'stores/bases';
import { v4 as uuidv4 } from 'uuid';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const navigationSt = navigationStore();
const baseSt = basesStore();

const allRegions = [
	'us-east-2',
	'us-east-1',
	'us-west-1',
	'us-west-2',
	'af-south-1',
	'ap-east-1',
	'ap-south-2',
	'ap-southeast-3',
	'ap-southeast-4',
	'ap-south-1',
	'ap-northeast-3',
	'ap-northeast-2',
	'ap-southeast-1',
	'ap-southeast-2',
	'ap-northeast-1',
	'ca-central-1',
	'eu-central-1',
	'eu-west-1',
	'eu-west-2',
	'eu-south-1',
	'eu-west-3',
	'eu-south-2',
	'eu-north-1',
	'eu-central-2',
	'il-central-1',
	'me-south-1',
	'me-central-1',
	'sa-east-1',
	'us-gov-east-1',
	'us-gov-west-1',
];

//====================================================
// Interfaces
//====================================================
interface AWSConnection {
	_id?: string;
	__v?: string;
	connectionName: string;
	system: string;
	enabled: boolean;
	region: string;
	secretAccessKey: string;
	accessKeyId: string;
	items: AWSConnectionItem[];
}

interface AWSConnectionItem {
	[x: string]: unknown;
}

//====================================================
// Data
//====================================================
const currentConnection: Ref<AWSConnection | null> = ref(null);
const currentConnectionClone: Ref<AWSConnection | null> = ref(null);
const currentConnectionItem: Ref<AWSConnectionItem | null> = ref(null);
const allConnections: Ref<Array<AWSConnection>> = ref([]);
const allModels: Ref<Map<string, Array<string>>> = ref(new Map());

const connectionItemRemoveDialog = ref(false);
const connectionRemoveDialog = ref(false);

const passwordVisible = ref(false);

const loading = ref(false);

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await getAllModels();
	await getAllConnections();
});

//====================================================
// Computed
//====================================================
/**
 * isDifferent
 */
const isDifferent = computed(() => {
	return !isEqual(currentConnection.value, currentConnectionClone.value);
});

/**
 * hasErrors
 */
const hasErrors = computed(() => {
	return '';
});

/**
 * allBases
 */
const allBases = computed(() => baseSt.getBases);

//====================================================
// Methods
//====================================================
/**
 * getAllConnections
 */
const getAllConnections = async () => {
	loading.value = true;

	const filter = {
		where: {
			system: 'AWSConnection',
		},
	};

	allConnections.value = [];

	try {
		const response = await towerAxios.get(
			`/connections?filter=${JSON.stringify(filter, undefined, '')}`,
		);

		if (response?.status === 200 && response.data.length > 0) {
			response.data.forEach((connection: AWSConnection) => {
				const tempConnection = {
					...connection,
					connectionName: `${connection.region} - ${connection.accessKeyId}`,
				};

				delete tempConnection.__v;

				if (tempConnection.items) {
					tempConnection.items = tempConnection.items.map((item) => {
						item._name = setConnectionItemName(item);
						item._id = uuidv4();
						return item;
					});
				}

				allConnections.value.push(tempConnection);
			});
		}
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error collecting AWS Secrets Manager details',
		});
	}
	loading.value = false;
};

/**
 * getAllModels
 */
const getAllModels = async () => {
	loading.value = true;

	const filter = {
		order: 'name ASC',
	};

	try {
		const response = await towerAxios.get(
			`/configurationModels?filter=${JSON.stringify(filter, undefined, '')}`,
		);
		if (response.status === 200) {
			response.data.forEach((el: ConfigurationModel) => {
				if (allModels.value.has(el.base)) {
					allModels.value.get(el.base)?.push(el.name);
				} else {
					allModels.value.set(el.base, [el.name]);
				}
			});
		}
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error collecting SCP details',
		});
	}

	loading.value = false;
};

/**
 * currentConnectionUpdated
 */
const currentConnectionUpdated = () => {
	passwordVisible.value = false;
	currentConnectionClone.value = cloneDeep(currentConnection.value);
	currentConnectionItem.value = null;
};

/**
 * addNewConnection
 */
const addNewConnection = () => {
	currentConnectionClone.value = {
		connectionName: 'New connection',
		items: [],
		region: '',
		system: 'AWSConnection',
		enabled: true,
		accessKeyId: '',
		secretAccessKey: '',
	};

	currentConnection.value = {
		connectionName: 'New connection',
		items: [],
		region: '',
		system: 'AWSConnection',
		enabled: true,
		accessKeyId: '',
		secretAccessKey: '',
	};

	currentConnectionItem.value = null;

	passwordVisible.value = false;
};

/**
 * addConnectionItem
 */
const addConnectionItem = () => {
	if (currentConnectionClone.value) {
		const temp: AWSConnectionItem = { _id: uuidv4() };
		temp._name = setConnectionItemName(temp);

		currentConnectionClone.value?.items.push(temp);

		currentConnectionItem.value = temp;
	}
};

/**
 * removeConnectionItem
 */
const removeConnectionItem = () => {
	if (currentConnectionClone.value) {
		currentConnectionClone.value.items =
			currentConnectionClone.value.items.filter((el) => {
				return el._id !== currentConnectionItem.value?._id;
			});

		currentConnectionItem.value = null;
	}
};

/**
 * removeConnection
 */
const removeConnection = async () => {
	if (currentConnection.value) {
		try {
			if (currentConnection.value?._id) {
				const response = await towerAxios.delete(
					`/connections/${currentConnection.value._id}`,
				);

				if (response.status === 204) {
					$q.notify({
						color: 'positive',
						position: 'top',
						message: 'Connection removed successfully',
					});

					currentConnection.value = null;
					currentConnectionClone.value = null;
				}
			}

			await getAllConnections();
		} catch (e) {
			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: 'Error deleting connection',
			});
		}
	}

	connectionRemoveDialog.value = false;
};

/**
 * setConnectionItemName
 */
const setConnectionItemName = (item: AWSConnectionItem) => {
	let _name = '';
	for (let i = 0; i < allBases.value.length; i++) {
		const base = allBases.value[i];
		if (item[base.name]) {
			_name += `${item[base.name]}`;
		} else {
			_name += '<<ANY>>';
		}

		if (i + 1 < allBases.value.length) {
			_name += '/';
		}
	}

	return _name;
};

/**
 * updateConnectionItemName
 */
const updateConnectionItemName = () => {
	if (currentConnectionItem.value) {
		currentConnectionItem.value._name = setConnectionItemName(
			currentConnectionItem.value,
		);
	}
};

/**
 * saveConnection
 */
const saveConnection = async () => {
	if (currentConnectionClone.value) {
		loading.value = true;

		const temp = cloneDeep(currentConnectionClone.value);
		temp.items = [];
		currentConnectionClone.value.items.forEach((item) => {
			const tempItem: AWSConnectionItem = {};
			for (const base of allBases.value) {
				tempItem[base.name] = item[base.name];
			}
			temp.items.push(tempItem);
		});

		try {
			const response = await towerAxios.patch('/connections', temp);
			if (response.status === 200) {
				await getAllConnections();
				currentConnection.value = cloneDeep(currentConnectionClone.value);
				currentConnection.value.connectionName = `${currentConnection.value.region} - ${currentConnection.value.accessKeyId}`;

				$q.notify({
					color: 'positive',
					position: 'top',
					message: 'Connection saved successfully',
				});
			}
		} catch (e) {
			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: 'Error saving connection',
			});
		}
	}

	loading.value = false;
};

//====================================================
// Watch
//====================================================
watch(
	() => isDifferent.value,
	(current) => {
		if (current && !loading.value) {
			navigationSt.preventNavigation();
		} else {
			navigationSt.allowNavigation();
		}
	},
);
</script>

<style scoped></style>
