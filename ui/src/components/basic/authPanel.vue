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

<!-- Frame of the pages shown before signing in (sign in, password,
     initialization): the identity, a container with the page, and the
     appearance, centered while there is room and scrolling when not -->
<template>
	<q-page class="tower-auth">
		<div class="tower-auth__workspace">
			<div class="tower-auth__identity">
				<img
					alt=""
					class="tower-auth__logo"
					height="384"
					src="../../assets/tower.png"
					width="384"
				/>
				<div class="tower-auth__product">
					<div class="tower-auth__name">Tower</div>
					<div class="tower-auth__tagline">Configuration server</div>
				</div>
			</div>
			<section :aria-labelledby="headingId" class="tower-auth__card">
				<h1 :id="headingId" class="tower-auth__title">{{ title }}</h1>
				<p v-if="description" class="tower-auth__description">
					{{ description }}
				</p>
				<slot />
			</section>
			<div class="tower-auth__appearance">
				<span aria-hidden="true" class="tower-auth__appearance-label"
					>Appearance</span
				>
				<segmented-control
					:model-value="appearance"
					:options="APPEARANCES"
					label="Appearance"
					@update:model-value="choose"
				/>
			</div>
		</div>
	</q-page>
</template>

<script lang="ts" setup>
import { ref, useId } from 'vue';
import { useQuasar } from 'quasar';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import {
	Appearance,
	APPEARANCES,
	appearanceOf,
	setAppearance,
} from 'components/basic/appearance';

defineProps<{
	title: string;
	description?: string;
}>();

const $q = useQuasar();
const headingId = useId();

// The same setting as in the application; nothing else on the page changes
const appearance = ref<Appearance>(appearanceOf($q));
const choose = (value: string) => {
	appearance.value = value as Appearance;
	setAppearance($q, appearance.value);
};
</script>
