<script setup>
import { ref } from 'vue';
import { TextBox } from '../../src/index.js';

const props = defineProps({ name: { type: String, default: 'world' } });
const greeting = ref('hello');
</script>

<template>
  <TextBox>{{ greeting }} {{ props.name }}</TextBox>
</template>
