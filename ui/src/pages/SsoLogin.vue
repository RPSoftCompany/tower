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
		const status = await userSt.restore(towerAxios);

		if (!userSt.isLoggedIn) {
			// New users have no groups yet
			await router.push(
				status === 403
					? '/insufficientPermissions?reason=noAccess'
					: '/login?ssoError=failed',
			);
			return;
		}

		await router.push('/configuration');
	} catch (e) {
		await router.push('/insufficientPermissions');
	}
});
</script>

<style scoped></style>
