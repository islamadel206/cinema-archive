<script lang="ts">
  import { OSCAR_CATEGORIES, localizeOscarCategory, awardStatusArabic, awardRecipientRole, type OscarRecognitionItem } from '../lib/award-categories';

  interface Props { nominations?: OscarRecognitionItem[] }
  let { nominations = [] }: Props = $props();
</script>

<section class="oscar-category-panel" aria-label="فئات جوائز الأوسكار">
  {#if nominations.length}
    <div class="oscar-records">
      <div class="oscar-records-heading">
        <b>فئات الأوسكار المرتبطة بهذا العمل</b>
        <span>{nominations.length} فئة مسجلة</span>
      </div>
      {#each nominations as item, index (item.id || index)}
        {@const localized = localizeOscarCategory(item.category)}
        <div class="oscar-record">
          <span class="oscar-record-status" class:won={item.status === 'win' || item.status === 'award'}>
            {awardStatusArabic(item.status)}
          </span>
          <div class="oscar-record-copy">
            <b>{localized?.name || item.category}</b>
            {#if localized}<small>{item.category}</small>{/if}
            {#if item.recipients?.length}
              <div class="oscar-recipient-list">
                {#each item.recipients as recipient, recipientIndex (recipient.id || recipient.name + recipientIndex)}
                  <div class="oscar-recipient">
                    <span class="oscar-recipient-role">{awardRecipientRole(item.category, recipient.type)}</span>
                    <b>{recipient.name}</b>
                    <span class="oscar-recipient-status" class:won={recipient.status === 'win' || recipient.status === 'award'}>
                      {awardStatusArabic(recipient.status || item.status)}
                    </span>
                  </div>
                {/each}
              </div>
            {:else}
              <small class="oscar-recipient-missing">اسم الفائز أو المرشح غير مسجل في المصدر الحالي</small>
            {/if}
          </div>
          {#if item.year}<time>{item.year}</time>{/if}
        </div>
      {/each}
    </div>
  {:else}
    <p class="oscar-no-categories">لا توجد فئات أوسكار مفصّلة محفوظة لهذا العمل في السجلات الحالية. لا يعني ذلك أنه لم يُرشّح.</p>
  {/if}

  <details class="oscar-guide">
    <summary>
      <span>دليل فئات الأوسكار ومعنى كل جائزة</span>
      <small>{OSCAR_CATEGORIES.length} فئة</small>
    </summary>
    <div class="oscar-guide-grid">
      {#each OSCAR_CATEGORIES as category (category.key)}
        <article class="oscar-guide-item">
          <div>
            <b>{category.name}</b>
            <small>{category.english}</small>
          </div>
          <p>{category.description}</p>
        </article>
      {/each}
    </div>
    <p class="oscar-guide-note">
      هذه فئات جوائز الاستحقاق الواردة في قواعد الأكاديمية للدورة 99. فئة العمل الموسيقي الأصلي قد لا تُمنح كل سنة. الجوائز الخاصة المنفصلة تشمل الأوسكار الفخري، وجائزة جان هيرشولت الإنسانية، وجائزة إيرفينغ جي ثالبرغ التذكارية، والجوائز العلمية والتقنية؛ وهي ليست فئات تنافسية ثابتة في كل حفل. جوائز الأوسكار مخصّصة للأفلام السينمائية المؤهلة، وليست جوائز للمسلسلات التلفزيونية.
    </p>
  </details>
</section>

<style>
  .oscar-category-panel { display:grid; gap:10px; min-width:0; }
  .oscar-records { display:grid; gap:6px; }
  .oscar-records-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; color:#e7e2db; font-size:11px; }
  .oscar-records-heading span { color:#b79b72; font-size:9px; }
  .oscar-record { display:grid; grid-template-columns:53px minmax(0,1fr) auto; align-items:center; gap:9px; padding:8px 10px; border:1px solid #343944; border-radius:8px; background:rgba(25,29,37,.8); }
  .oscar-record-status { display:grid; place-items:center; min-height:22px; border:1px solid #48404a; border-radius:6px; color:#c6bdc4; background:#24232a; font-size:9px; font-weight:850; }
  .oscar-record-status.won { border-color:#725a3a; color:#e6c28b; background:#30281e; }
  .oscar-record-copy { display:grid; gap:2px; min-width:0; }
  .oscar-record-copy b { color:#eee9e2; font-size:10px; line-height:1.45; }
  .oscar-record-copy small { color:#8f96a2; font-size:8px; overflow-wrap:anywhere; }
  .oscar-recipient-list { display:grid; gap:4px; margin-top:4px; }
  .oscar-recipient { display:flex; align-items:center; flex-wrap:wrap; gap:5px; min-width:0; }
  .oscar-recipient-role { color:#bca47f; font-size:8px; }
  .oscar-recipient b { color:#f2e7d5; font-size:10px; font-weight:850; overflow-wrap:anywhere; }
  .oscar-recipient-status { padding:2px 5px; border:1px solid #45404a; border-radius:5px; color:#b9b3bd; font-size:8px; }
  .oscar-recipient-status.won { border-color:#725a3a; color:#e6c28b; background:#30281e; }
  .oscar-recipient-missing { display:block; margin-top:4px; color:#777f8b !important; font-size:8px !important; }
  .oscar-record time { color:#c1a477; font-size:10px; font-weight:850; font-variant-numeric:tabular-nums; }
  .oscar-no-categories { margin:0; padding:9px 11px; border:1px dashed #42404a; border-radius:8px; color:#aeb0b8; font-size:10px; line-height:1.7; }
  .oscar-guide { border:1px solid rgba(200,166,109,.25); border-radius:9px; background:rgba(17,20,27,.7); overflow:hidden; }
  .oscar-guide summary { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:11px 12px; color:#e3c18a; cursor:pointer; list-style:none; font-size:10px; font-weight:900; }
  .oscar-guide summary::-webkit-details-marker { display:none; }
  .oscar-guide summary::after { content:'＋'; color:#c5a574; font-size:13px; }
  .oscar-guide[open] summary::after { content:'−'; }
  .oscar-guide summary small { margin-inline-start:auto; color:#9c8a70; font-size:9px; font-weight:700; }
  .oscar-guide-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; padding:0 9px 9px; }
  .oscar-guide-item { min-width:0; padding:9px; border:1px solid #303641; border-radius:7px; background:#1a1e26; }
  .oscar-guide-item div { display:grid; gap:2px; }
  .oscar-guide-item b { color:#ece7df; font-size:10px; line-height:1.5; }
  .oscar-guide-item small { color:#b49b76; font-size:8px; }
  .oscar-guide-item p { margin:5px 0 0; color:#aeb1ba; font-size:9px; line-height:1.65; }
  .oscar-guide-note { margin:0; padding:9px 12px 11px; border-top:1px solid rgba(255,255,255,.06); color:#858c98; font-size:9px; line-height:1.7; }
  @media(max-width:520px) {
    .oscar-guide-grid { grid-template-columns:1fr; }
    .oscar-record { grid-template-columns:45px minmax(0,1fr) auto; gap:7px; padding:7px 8px; }
    .oscar-record-copy b { font-size:9px; }
  }
</style>