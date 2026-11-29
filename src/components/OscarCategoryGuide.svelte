<script lang="ts">
  import { OSCAR_CATEGORIES, localizeOscarCategory, awardStatusArabic, awardRecipientRole, type OscarRecognitionItem } from '../lib/award-categories';

  interface Props { nominations?: OscarRecognitionItem[]; workTitle?: string }
  let { nominations = [], workTitle = '' }: Props = $props();
  const WORK_CATEGORIES = new Set([
    'picture', 'animated-feature', 'animated-short', 'documentary-feature',
    'documentary-short', 'international-feature', 'live-action-short'
  ]);
</script>

<section class="oscar-category-panel" aria-label="فئات جوائز الأوسكار">
  <details class="oscar-guide">
    <summary>
      <span>دليل فئات الأوسكار ومعنى كل جائزة</span>
      <small>{OSCAR_CATEGORIES.length} فئة</small>
    </summary>
    <p class="oscar-guide-intro">
      يضم كل قسم شرح الجائزة، ويعرض أسفله اسم الفيلم أو الشخص المرتبط بهذه الفئة في سجل العمل المفتوح، مع توضيح هل هو فوز أم ترشيح. غياب الاسم يعني أن المصدر الحالي لا يحتوي على سجل موثق لهذه الفئة، وليس دليلًا على عدم وجود ترشيح.
    </p>
    <div class="oscar-guide-grid">
      {#each OSCAR_CATEGORIES as category (category.key)}
        {@const relatedRecords = nominations.filter((item) => localizeOscarCategory(item.category)?.key === category.key)}
        <article class="oscar-guide-item">
          <div class="oscar-guide-category">
            <b>{category.name}</b>
            <small>{category.english}</small>
          </div>
          <p>{category.description}</p>
          {#if relatedRecords.length}
            <div class="oscar-guide-recognitions">
              {#each relatedRecords as item, itemIndex (item.id || itemIndex)}
                <div class="oscar-guide-recognition">
                  <div class="oscar-guide-recognition-meta">
                    <span class="oscar-recognition-status" class:won={item.status === 'win' || item.status === 'award'}>
                      {awardStatusArabic(item.status)}
                    </span>
                    {#if item.year}<time>{item.year}</time>{/if}
                  </div>
                  {#if item.recipients?.length}
                    {#each item.recipients as recipient, recipientIndex (recipient.id || recipient.name + recipientIndex)}
                      <div class="oscar-guide-recipient">
                        <span>{awardRecipientRole(item.category, recipient.type)}</span>
                        <b>{recipient.name}</b>
                        <small class:won={recipient.status === 'win' || recipient.status === 'award'}>
                          {awardStatusArabic(recipient.status || item.status)}
                        </small>
                      </div>
                    {/each}
                  {:else if WORK_CATEGORIES.has(category.key) && workTitle}
                    <div class="oscar-guide-recipient">
                      <span>{awardRecipientRole(item.category, 'work')}</span>
                      <b>{workTitle}</b>
                      <small class:won={item.status === 'win' || item.status === 'award'}>
                        {awardStatusArabic(item.status)}
                      </small>
                    </div>
                  {:else}
                    <small class="oscar-guide-missing-name">الفئة مسجلة لهذا العمل، لكن اسم الفائز أو المرشح غير متوفر في المصدر الحالي.</small>
                  {/if}
                </div>
              {/each}
            </div>
          {:else}
            <small class="oscar-guide-no-record">لا توجد بيانات موثقة مرتبطة بهذا العمل في هذه الفئة حاليًا.</small>
          {/if}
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
  .oscar-guide { border:1px solid rgba(200,166,109,.25); border-radius:9px; background:rgba(17,20,27,.7); overflow:hidden; }
  .oscar-guide summary { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:11px 12px; color:#e3c18a; cursor:pointer; list-style:none; font-size:10px; font-weight:900; }
  .oscar-guide summary::-webkit-details-marker { display:none; }
  .oscar-guide summary::after { content:'＋'; color:#c5a574; font-size:13px; }
  .oscar-guide[open] summary::after { content:'−'; }
  .oscar-guide summary small { margin-inline-start:auto; color:#9c8a70; font-size:9px; font-weight:700; }
  .oscar-guide-intro { margin:0; padding:0 12px 10px; color:#9fa5af; font-size:9px; line-height:1.8; }
  .oscar-guide-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; padding:0 9px 9px; }
  .oscar-guide-item { display:grid; align-content:start; gap:5px; min-width:0; padding:9px; border:1px solid #303641; border-radius:7px; background:#1a1e26; }
  .oscar-guide-category { display:grid; gap:2px; }
  .oscar-guide-item b { color:#ece7df; font-size:10px; line-height:1.5; }
  .oscar-guide-item .oscar-guide-category small { color:#b49b76; font-size:8px; }
  .oscar-guide-item p { margin:0; color:#aeb1ba; font-size:9px; line-height:1.65; }
  .oscar-guide-recognitions { display:grid; gap:5px; margin-top:3px; }
  .oscar-guide-recognition { display:grid; gap:4px; padding:6px 7px; border:1px solid rgba(200,166,109,.2); border-radius:6px; background:rgba(11,14,19,.55); }
  .oscar-guide-recognition-meta { display:flex; align-items:center; gap:6px; }
  .oscar-recognition-status { padding:2px 5px; border:1px solid #45404a; border-radius:5px; color:#c1bac3; font-size:8px; }
  .oscar-recognition-status.won { border-color:#725a3a; color:#e6c28b; background:#30281e; }
  .oscar-guide-recognition time { margin-inline-start:auto; color:#bba078; font-size:9px; font-weight:800; font-variant-numeric:tabular-nums; }
  .oscar-guide-recipient { display:flex; flex-wrap:wrap; align-items:center; gap:5px; min-width:0; }
  .oscar-guide-recipient > span { color:#bca47f; font-size:8px; }
  .oscar-guide-recipient b { color:#f2e7d5; font-size:10px; font-weight:850; overflow-wrap:anywhere; }
  .oscar-guide-recipient small { padding:1px 4px; border:1px solid #45404a; border-radius:4px; color:#b9b3bd; font-size:8px; }
  .oscar-guide-recipient small.won { border-color:#725a3a; color:#e6c28b; background:#30281e; }
  .oscar-guide-missing-name,.oscar-guide-no-record { color:#858c98; font-size:8px; line-height:1.6; }
  .oscar-guide-note { margin:0; padding:9px 12px 11px; border-top:1px solid rgba(255,255,255,.06); color:#858c98; font-size:9px; line-height:1.7; }
  @media(max-width:520px) { .oscar-guide-grid { grid-template-columns:1fr; } }
</style>