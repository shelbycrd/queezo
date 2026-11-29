<script setup>
defineProps({
  rowsOnly:Boolean,
  weeks:{type:Number, default:5},
});
</script>

<template>
  <div :class="rowsOnly ? null : 'home-deadline-layout'">
    <div v-if="!rowsOnly" class="home-deadline-calendar">
      <div class="home-deadline-toolbar home-deadline-month">
        <span class="sk sk-line"></span><span class="sk sk-line"></span>
        <span class="sk sk-line"></span><span class="sk sk-line home-deadline-today-placeholder"></span>
      </div>
      <table class="home-deadline-grid">
        <thead><tr><th v-for="day in 7" :key="day"><span class="sk sk-line"></span></th></tr></thead>
        <tbody>
          <tr v-for="week in weeks" :key="week">
            <td v-for="day in 7" :key="day"><span class="sk home-deadline-day-placeholder"></span></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div :class="rowsOnly ? null : 'home-deadline-results'">
      <div v-if="!rowsOnly" class="home-deadline-toolbar home-deadline-filter">
        <span class="sk sk-line home-deadline-all-placeholder"></span>
      </div>
      <ul class="home-deadline-list">
        <li v-for="row in 4" :key="row" class="home-deadline-entry">
          <span class="sk sk-line" :style="{width:(row % 2 ? 75 : 60) + '%'}"></span>
          <span class="sk sk-line sk-small" style="width:50%"></span>
        </li>
      </ul>
    </div>
  </div>
</template>
