<template>
	<div></div>
</template>

<script setup lang="ts">
import { onBeforeMount } from 'vue';
import { towerAxios } from 'boot/axios';
import { userStore } from 'stores/user';
import { useRouter } from 'vue-router';

const userSt = userStore();
const router = useRouter();

onBeforeMount(async () => {
	if (userSt) {
		userSt.$reset();
	}

	try {
		await userSt.restore(towerAxios);

		if (!userSt.isLoggedIn) {
			await router.push('/insufficientPermissions');
			return;
		}

		await router.push('/configuration');
	} catch (e) {
		await router.push('/insufficientPermissions');
	}
});
</script>

<style scoped></style>
