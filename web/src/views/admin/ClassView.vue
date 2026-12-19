<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/admin/classes')

const grade = ref('全部年级')
const keyword = ref('')
const page = ref(1)
const PAGE_SIZE = 5

const grades = computed(() => (data.value && data.value.grades) || [])
const all = computed(() => (data.value && data.value.classes) || [])
const filtered = computed(function () {
  return all.value.filter(function (c: any) {
    const g = grade.value === '全部年级' || c.grade === grade.value
    const kw = !keyword.value.trim() || (c.name + c.head).indexOf(keyword.value.trim()) >= 0
    return g && kw
  })
})
const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE_SIZE)))
const pageRows = computed(function () {
  const start = (page.value - 1) * PAGE_SIZE
  return filtered.value.slice(start, start + PAGE_SIZE)
})

function setGrade(g: string) { grade.value = g; page.value = 1 }
function go(p: number) { if (p < 1 || p > totalPages.value) return; page.value = p }
function todo(label: string) { ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn') }

defineOptions({ name: 'admin-class-ClassView' })
</script>

<template>
  <div>
    <PageHeader title="班级管理" subtitle="统一维护班级建制、班主任配置与考勤概览">
      <template #actions>
        <span class="tag tag-outline">示例数据</span>
        <button class="btn btn-primary" type="button" @click="todo('新建班级')">
          <Icon name="grid" :size="16" />新建班级
        </button>
      </template>
    </PageHeader>

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 220px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="班级管理没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <section class="stats">
        <div v-for="s in data.stats" :key="s.label" class="stat">
          <span class="stat-ico"><Icon :name="s.icon" :size="20" /></span>
          <div>
            <div class="stat-label">{{ s.label }}</div>
            <div class="stat-value">{{ s.value }}<small>{{ s.unit }}</small></div>
          </div>
        </div>
      </section>

      <div class="card" style="margin-top: 16px">
        <div class="card-head">
          <Icon name="grid" :size="18" class="text-primary" />
          <h3>班级列表</h3>
          <span class="tag" style="margin-left: auto">共 {{ filtered.length }} 个</span>
          <input v-model="keyword" class="input" type="search" placeholder="搜索班级 / 班主任" style="width: 200px" aria-label="搜索班级" />
        </div>
        <div class="card-body card-body-tight">
          <div class="chips">
            <button
              v-for="g in grades"
              :key="g"
              class="chip"
              :class="{ 'is-active': grade === g }"
              type="button"
              @click="setGrade(g)"
            >{{ g }}</button>
          </div>
        </div>

        <template v-if="pageRows.length">
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>班级</th>
                  <th>班主任</th>
                  <th class="r">在班人数</th>
                  <th class="r">出勤率</th>
                  <th class="r">平均分</th>
                  <th>状态</th>
                  <th class="r">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in pageRows" :key="c.id">
                  <td class="cell-main">{{ c.name }}</td>
                  <td>
                    <span v-if="c.head === '—'" class="hint">未配置</span>
                    <span v-else>{{ c.head }}</span>
                  </td>
                  <td class="r num">{{ c.students }}</td>
                  <td class="r num">{{ c.attendance ? c.attendance + '%' : '—' }}</td>
                  <td class="r num">{{ c.avg || '—' }}</td>
                  <td><span class="tag" :class="'tag-' + c.status.tone">{{ c.status.text }}</span></td>
                  <td class="r">
                    <div class="ops">
                      <button type="button" @click="todo('查看班级 ' + c.name)">查看</button>
                      <button type="button" @click="todo('编辑班级 ' + c.name)">编辑</button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="pager" style="padding: 12px 18px">
            <span class="hint num">第 {{ page }} / {{ totalPages }} 页 · 每页 {{ PAGE_SIZE }} 条</span>
            <div class="pager-pages">
              <button class="pg" type="button" :class="{ 'is-disabled': page === 1 }" @click="go(page - 1)">上一页</button>
              <button
                v-for="p in totalPages"
                :key="p"
                class="pg"
                type="button"
                :class="{ 'is-active': p === page }"
                @click="go(p)"
              >{{ p }}</button>
              <button class="pg" type="button" :class="{ 'is-disabled': page === totalPages }" @click="go(page + 1)">下一页</button>
            </div>
          </div>
        </template>
        <div v-else class="card-body">
          <FilterEmpty text="没有符合条件的班级，试试切换年级或清空搜索。" />
        </div>
      </div>
    </template>
  </div>
</template>
