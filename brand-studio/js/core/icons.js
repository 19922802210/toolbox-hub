/* 品牌设计生成器 · 内置图标库（纯数据 + 查询）
 * 全部为本项目自行绘制的 24×24 网格图标，随本仓库以 MIT 许可发布，不引用任何外部图标库。
 * style：line = 线性（描边 2，圆头圆角），solid = 面性（填充，fill-rule evenodd）。
 * tags：英文关键词，供搜索和「一键生成」按行业挑图标。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./path.js'));
  else (root.BrandStudio = root.BrandStudio || {}).Icons = factory(root.BrandStudio.Path);
})(typeof self !== 'undefined' ? self : this, function (Path) {
  'use strict';

  const GRID = 24;
  const STROKE = 2;
  const CATEGORIES = ['business', 'food', 'nature', 'life', 'creative', 'symbol'];

  const LIST = [
    {
      id: 'building',
      zh: '建筑',
      en: 'Building',
      cat: 'business',
      style: 'line',
      tags: 'property office city business realestate',
      d: 'M3 21h18M5 21V4.5A1.5 1.5 0 0 1 6.5 3h7A1.5 1.5 0 0 1 15 4.5V21M15 9h3.5A1.5 1.5 0 0 1 20 10.5V21M8.5 7h3M8.5 11h3M8.5 15h3M17 13h1M17 17h1'
    },
    {
      id: 'shopping-bag',
      zh: '购物袋',
      en: 'Shopping bag',
      cat: 'business',
      style: 'line',
      tags: 'retail shop fashion mall',
      d: 'M5 8h14l-1.2 11.2A2 2 0 0 1 15.8 21H8.2a2 2 0 0 1-2-1.8L5 8zM9 10V7a3 3 0 0 1 6 0v3'
    },
    {
      id: 'key',
      zh: '钥匙',
      en: 'Key',
      cat: 'business',
      style: 'line',
      tags: 'property security rental hotel realestate',
      d: 'M10.5 13.5a4.5 4.5 0 1 1-6.36 6.36a4.5 4.5 0 0 1 6.36-6.36zM10.5 13.5L20 4M16.5 7.5l2.5 2.5M14 10l2 2'
    },
    {
      id: 'shield',
      zh: '盾牌',
      en: 'Shield',
      cat: 'symbol',
      style: 'line',
      tags: 'security insurance property safety',
      d: 'M12 3l7.5 3v5.5c0 4.6-3.1 8.4-7.5 9.5c-4.4-1.1-7.5-4.9-7.5-9.5V6L12 3z'
    },
    {
      id: 'shield-check',
      zh: '安心盾牌',
      en: 'Shield check',
      cat: 'symbol',
      style: 'line',
      tags: 'security insurance trust safety health',
      d: 'M12 3l7.5 3v5.5c0 4.6-3.1 8.4-7.5 9.5c-4.4-1.1-7.5-4.9-7.5-9.5V6L12 3zM8.5 12l2.5 2.5 4.5-5'
    },
    {
      id: 'leaf',
      zh: '叶子',
      en: 'Leaf',
      cat: 'nature',
      style: 'line',
      tags: 'nature eco tea health organic garden agriculture',
      d: 'M5 19C5 11 10 5 20 4c-.5 10-6 15-15 15zM5 19l8-8'
    },
    {
      id: 'coffee',
      zh: '咖啡',
      en: 'Coffee',
      cat: 'food',
      style: 'line',
      tags: 'cafe drink food tea',
      d: 'M4 9h12v4.5A5.5 5.5 0 0 1 10.5 19h-1A5.5 5.5 0 0 1 4 13.5V9zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M3 21.5h14M8 2.5c-.8 1 .8 2 0 3.5M12 2.5c-.8 1 .8 2 0 3.5'
    },
    {
      id: 'wrench',
      zh: '扳手',
      en: 'Wrench',
      cat: 'symbol',
      style: 'solid',
      tags: 'repair maintenance auto property service tools',
      d: 'M4.39 17.16A1.74 1.74 0 0 0 6.84 19.61L15.15 11.3A4.7 4.7 0 0 0 21.34 5.12L19.12 7.34L16.66 4.88L18.88 2.66A4.7 4.7 0 0 0 12.7 8.85Z'
    },
    {
      id: 'chat',
      zh: '对话框',
      en: 'Chat bubble',
      cat: 'symbol',
      style: 'line',
      tags: 'community service consulting social education',
      d: 'M5 4.5h14A2.5 2.5 0 0 1 21.5 7v8a2.5 2.5 0 0 1-2.5 2.5h-8l-4.5 3.5v-3.5H5A2.5 2.5 0 0 1 2.5 15V7A2.5 2.5 0 0 1 5 4.5zM7.5 11h.01M12 11h.01M16.5 11h.01'
    },
    {
      id: 'lightning',
      zh: '闪电',
      en: 'Lightning',
      cat: 'symbol',
      style: 'solid',
      tags: 'tech energy fast fitness delivery',
      d: 'M13.5 2L4.5 13.5h6.5L9.5 22l10-12h-6.5L13.5 2z'
    },
    {
      id: 'heart',
      zh: '心形',
      en: 'Heart',
      cat: 'symbol',
      style: 'solid',
      tags: 'care health love community beauty pet',
      d: 'M12 20.5c-.4 0-.8-.1-1.1-.4C6.4 16.3 3 13.3 3 9.4 3 6.5 5.2 4.3 8 4.3c1.6 0 3 .8 4 2 1-1.2 2.4-2 4-2 2.8 0 5 2.2 5 5.1 0 3.9-3.4 6.9-7.9 10.7-.3.3-.7.4-1.1.4z'
    },
    {
      id: 'star',
      zh: '星星',
      en: 'Star',
      cat: 'symbol',
      style: 'solid',
      tags: 'quality kids entertainment general education',
      d: 'M12 2.5L14.53 9.22L21.7 9.55L16.09 14.03L18 20.95L12 17L6 20.95L7.91 14.03L2.3 9.55L9.47 9.22Z'
    },
    {
      id: 'pin',
      zh: '定位',
      en: 'Map pin',
      cat: 'life',
      style: 'line',
      tags: 'location travel local property delivery',
      d: 'M12 21.5s-6.5-6-6.5-11.5a6.5 6.5 0 0 1 13 0c0 5.5-6.5 11.5-6.5 11.5zM12 7.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z'
    },
    {
      id: 'landmark',
      zh: '地标',
      en: 'Landmark',
      cat: 'business',
      style: 'line',
      tags: 'government finance museum property education law',
      d: 'M3 9.5L12 4l9 5.5M4 9.5h16M6 9.5v7.5M10 9.5v7.5M14 9.5v7.5M18 9.5v7.5M3 20h18M4.5 17h15'
    },
    {
      id: 'house',
      zh: '房子',
      en: 'House',
      cat: 'life',
      style: 'line',
      tags: 'home property realestate cleaning decoration',
      d: 'M3.5 11L12 4l8.5 7M5.5 9.5V20h13V9.5M10 20v-5.5h4V20'
    },
    {
      id: 'car',
      zh: '汽车',
      en: 'Car',
      cat: 'life',
      style: 'line',
      tags: 'auto transport parking travel delivery',
      d: 'M3 16.5V13l2.4-4.4A2 2 0 0 1 7.2 7.5h8.6a2 2 0 0 1 1.6.8L20 12l.8.3a1.5 1.5 0 0 1 .7 1.4v2.8M3 16.5h2M9 16.5h6M19 16.5h2.5M7 18.5a2 2 0 1 0 0-4a2 2 0 1 0 0 4zM17 18.5a2 2 0 1 0 0-4a2 2 0 1 0 0 4zM5.5 12h14.5'
    },
    {
      id: 'tree',
      zh: '树',
      en: 'Tree',
      cat: 'nature',
      style: 'line',
      tags: 'nature garden eco outdoor agriculture',
      d: 'M12 2.5L5.5 11h3L4.5 17h15l-4-6h3L12 2.5zM12 17v4.5'
    },
    {
      id: 'mountain',
      zh: '山',
      en: 'Mountain',
      cat: 'nature',
      style: 'line',
      tags: 'outdoor travel nature sport',
      d: 'M2.5 20L9 8.5l4 6.5 2.5-3.5L21.5 20H2.5zM7.2 11.7L9 13l1.6-1.4'
    },
    {
      id: 'wave',
      zh: '波浪',
      en: 'Waves',
      cat: 'nature',
      style: 'line',
      tags: 'water sea swim travel cleaning',
      d: 'M2.5 8c2.4 0 2.4-2 4.75-2S9.6 8 12 8s2.4-2 4.75-2S19.1 8 21.5 8M2.5 13c2.4 0 2.4-2 4.75-2S9.6 13 12 13s2.4-2 4.75-2 2.35 2 4.75 2M2.5 18c2.4 0 2.4-2 4.75-2S9.6 18 12 18s2.4-2 4.75-2 2.35 2 4.75 2'
    },
    {
      id: 'gear',
      zh: '齿轮',
      en: 'Gear',
      cat: 'symbol',
      style: 'solid',
      tags: 'tech engineering repair industry auto',
      d: 'M10.52 4.55L10.75 2.08L13.25 2.08L13.48 4.55L16.22 5.68L18.13 4.1L19.9 5.87L18.32 7.78L19.45 10.52L21.92 10.75L21.92 13.25L19.45 13.48L18.32 16.22L19.9 18.13L18.13 19.9L16.22 18.32L13.48 19.45L13.25 21.92L10.75 21.92L10.52 19.45L7.78 18.32L5.87 19.9L4.1 18.13L5.68 16.22L4.55 13.48L2.08 13.25L2.08 10.75L4.55 10.52L5.68 7.78L4.1 5.87L5.87 4.1L7.78 5.68ZM15.2 12A3.2 3.2 0 1 0 8.8 12A3.2 3.2 0 1 0 15.2 12Z'
    },
    {
      id: 'book',
      zh: '书本',
      en: 'Book',
      cat: 'creative',
      style: 'line',
      tags: 'education library bookstore culture',
      d: 'M5 4.5A2 2 0 0 1 7 2.5h12v15H7a2 2 0 0 0-2 2v-15zM5 19.5a2 2 0 0 0 2 2h12v-4M9 7h6'
    },
    {
      id: 'camera',
      zh: '相机',
      en: 'Camera',
      cat: 'creative',
      style: 'line',
      tags: 'photo studio media travel wedding',
      d: 'M4 7.5h3l1.8-2.5h6.4L17 7.5h3a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5V9A1.5 1.5 0 0 1 4 7.5zM12 9.8a3.7 3.7 0 1 0 0 7.4a3.7 3.7 0 1 0 0-7.4z'
    },
    {
      id: 'music',
      zh: '音乐',
      en: 'Music',
      cat: 'creative',
      style: 'line',
      tags: 'music entertainment education club',
      d: 'M9 17.5V5.5l11-2.5v12M9 17.5a2.75 2.75 0 1 1-5.5 0a2.75 2.75 0 1 1 5.5 0zM20 15a2.75 2.75 0 1 1-5.5 0a2.75 2.75 0 1 1 5.5 0zM9 9l11-2.5'
    },
    {
      id: 'flower',
      zh: '花',
      en: 'Flower',
      cat: 'nature',
      style: 'line',
      tags: 'florist beauty garden wedding nature',
      d: 'M12 21.5V13M12 13c-3.6 0-6-2.6-6-6.5V4l3 2 3-3 3 3 3-2v2.5c0 3.9-2.4 6.5-6 6.5zM12 18c-1.2-1.6-3.2-2.4-5.5-2.2.4 2.4 2.4 3.9 5.5 3.7M12 18c1.2-1.6 3.2-2.4 5.5-2.2-.4 2.4-2.4 3.9-5.5 3.7'
    },
    {
      id: 'sun',
      zh: '太阳',
      en: 'Sun',
      cat: 'nature',
      style: 'line',
      tags: 'energy travel kids nature agriculture',
      d: 'M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0zM12 5.2L12 2.7M16.81 7.19L18.58 5.42M18.8 12L21.3 12M16.81 16.81L18.58 18.58M12 18.8L12 21.3M7.19 16.81L5.42 18.58M5.2 12L2.7 12M7.19 7.19L5.42 5.42'
    },
    {
      id: 'moon',
      zh: '月亮',
      en: 'Moon',
      cat: 'nature',
      style: 'line',
      tags: 'night hotel sleep bar',
      d: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z'
    },
    {
      id: 'cloud',
      zh: '云',
      en: 'Cloud',
      cat: 'nature',
      style: 'line',
      tags: 'tech weather software',
      d: 'M7 19h10.5a4.5 4.5 0 0 0 .6-8.96A6 6 0 0 0 6.6 9.1 5 5 0 0 0 7 19z'
    },
    {
      id: 'drop',
      zh: '水滴',
      en: 'Water drop',
      cat: 'nature',
      style: 'line',
      tags: 'water cleaning beauty health',
      d: 'M12 3c3.2 3.6 6.5 7.6 6.5 11.2a6.5 6.5 0 0 1-13 0C5.5 10.6 8.8 6.6 12 3z'
    },
    {
      id: 'flame',
      zh: '火焰',
      en: 'Flame',
      cat: 'food',
      style: 'solid',
      tags: 'food bbq energy fitness restaurant',
      d: 'M12 22c-4 0-7-2.9-7-6.8 0-3.3 2.2-5.6 4-7.6.3 1.7 1.2 3 2.6 3.7C11 7.6 12.7 4.6 15.6 2.5c-.4 3 1 5 2.2 6.7 1.1 1.6 2.2 3.4 2.2 5.8 0 4-3.6 7-8 7z'
    },
    {
      id: 'crown',
      zh: '皇冠',
      en: 'Crown',
      cat: 'symbol',
      style: 'line',
      tags: 'premium luxury beauty fashion',
      d: 'M3.5 8l4.3 3.6L12 5l4.2 6.6L20.5 8l-1.8 10.5H5.3L3.5 8zM5.5 21h13'
    },
    {
      id: 'diamond',
      zh: '钻石',
      en: 'Diamond',
      cat: 'symbol',
      style: 'line',
      tags: 'jewelry premium luxury finance',
      d: 'M7 4h10l4 5.5L12 20.5 3 9.5 7 4zM3 9.5h18M9.5 4L8 9.5l4 11 4-11L14.5 4'
    },
    {
      id: 'anchor',
      zh: '锚',
      en: 'Anchor',
      cat: 'life',
      style: 'line',
      tags: 'marine travel logistics seafood',
      d: 'M12 7.5a2.25 2.25 0 1 0 0-4.5a2.25 2.25 0 1 0 0 4.5zM12 7.5V21M8.5 11h7M4.5 13a7.5 7.5 0 0 0 15 0M2.5 14.5l2-1.5 2 1.5M17.5 14.5l2-1.5 2 1.5'
    },
    {
      id: 'rocket',
      zh: '火箭',
      en: 'Rocket',
      cat: 'symbol',
      style: 'line',
      tags: 'startup tech education kids',
      d: 'M12 2.5c3 2.2 4.8 5.8 4.8 10l-1.8 3.5H9l-1.8-3.5c0-4.2 1.8-7.8 4.8-10zM9 16l-3 2.5.8-4.8M15 16l3 2.5-.8-4.8M10.5 19.5L12 22l1.5-2.5M12 8.5a1.6 1.6 0 1 0 0 3.2a1.6 1.6 0 1 0 0-3.2z'
    },
    {
      id: 'paw',
      zh: '爪印',
      en: 'Paw',
      cat: 'life',
      style: 'solid',
      tags: 'pet vet animal',
      d: 'M12 12.5c-2.8 0-6 3.4-6 6.1 0 1.6 1.2 2.4 2.8 2.4 1.2 0 2-.6 3.2-.6s2 .6 3.2.6c1.6 0 2.8-.8 2.8-2.4 0-2.7-3.2-6.1-6-6.1zM4.8 12.3a2 2 0 1 0 0-4a2 2 0 1 0 0 4zM9.2 8.5a2.2 2.2 0 1 0 0-4.4a2.2 2.2 0 1 0 0 4.4zM14.8 8.5a2.2 2.2 0 1 0 0-4.4a2.2 2.2 0 1 0 0 4.4zM19.2 12.3a2 2 0 1 0 0-4a2 2 0 1 0 0 4z'
    },
    {
      id: 'scissors',
      zh: '剪刀',
      en: 'Scissors',
      cat: 'creative',
      style: 'line',
      tags: 'salon barber craft tailor beauty',
      d: 'M6 9a3 3 0 1 0 0-6a3 3 0 1 0 0 6zM6 21a3 3 0 1 0 0-6a3 3 0 1 0 0 6zM8.4 7.8L20 16M8.4 16.2L20 8'
    },
    {
      id: 'brush',
      zh: '画笔',
      en: 'Brush',
      cat: 'creative',
      style: 'line',
      tags: 'art design decoration studio painting',
      d: 'M19.5 3.5c.6.6.6 1.6 0 2.2l-7.6 7.6-2.2-2.2 7.6-7.6c.6-.6 1.6-.6 2.2 0zM9.7 11.1c-2.4-.2-4.2 1.4-4.4 3.8-.1 1.6-.8 2.9-2.3 3.6 3 2.2 7.6 1.9 8.6-1.2.4-1.5.2-2.9-.6-4'
    },
    {
      id: 'pen',
      zh: '钢笔',
      en: 'Pen',
      cat: 'creative',
      style: 'line',
      tags: 'writing studio design education law office',
      d: 'M12 21.5l-5-8.5 2-7.5h6l2 7.5-5 8.5zM12 21.5v-7M12 14.5a1.2 1.2 0 1 0 0-2.4a1.2 1.2 0 1 0 0 2.4zM9 5.5V2.5h6v3'
    },
    {
      id: 'globe',
      zh: '地球',
      en: 'Globe',
      cat: 'life',
      style: 'line',
      tags: 'international travel internet education logistics',
      d: 'M12 21.5a9.5 9.5 0 1 0 0-19a9.5 9.5 0 1 0 0 19zM2.5 12h19M12 2.5c2.6 2.6 3.8 6 3.8 9.5S14.6 18.9 12 21.5M12 2.5C9.4 5.1 8.2 8.5 8.2 12s1.2 6.9 3.8 9.5'
    },
    {
      id: 'bell',
      zh: '铃铛',
      en: 'Bell',
      cat: 'symbol',
      style: 'line',
      tags: 'notice service hotel community',
      d: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5l1.5-2zM10 21a2 2 0 0 0 4 0'
    },
    {
      id: 'gift',
      zh: '礼物',
      en: 'Gift',
      cat: 'symbol',
      style: 'line',
      tags: 'present shop promotion retail kids',
      d: 'M3.5 8.5h17v4h-17zM5 12.5V21h14v-8.5M12 8.5V21M12 8.5c-1.5-3.5-5.5-4.5-6-2s3.3 2 6 2zM12 8.5c1.5-3.5 5.5-4.5 6-2s-3.3 2-6 2z'
    },
    {
      id: 'lock',
      zh: '锁',
      en: 'Lock',
      cat: 'business',
      style: 'line',
      tags: 'security safe privacy property',
      d: 'M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5V12a1.5 1.5 0 0 1 1.5-1.5zM8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5'
    },
    {
      id: 'mail',
      zh: '信封',
      en: 'Mail',
      cat: 'business',
      style: 'line',
      tags: 'contact post logistics office',
      d: 'M4.5 5.5h15A1.5 1.5 0 0 1 21 7v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17V7a1.5 1.5 0 0 1 1.5-1.5zM3.5 6.5l8.5 6.5 8.5-6.5'
    },
    {
      id: 'chart',
      zh: '增长图表',
      en: 'Chart',
      cat: 'business',
      style: 'line',
      tags: 'finance consulting data business',
      d: 'M3.5 3.5v17h17M7.5 16v-4M11.5 16V9.5M15.5 16v-6M19.5 16V6'
    },
    {
      id: 'cutlery',
      zh: '餐具',
      en: 'Cutlery',
      cat: 'food',
      style: 'line',
      tags: 'restaurant food catering',
      d: 'M6.5 2.5v6a3 3 0 0 0 6 0v-6M9.5 2.5V21.5M17.5 21.5V2.5c-2.2 1.6-3 4.4-3 8v3h3'
    },
    {
      id: 'bowl',
      zh: '汤碗',
      en: 'Bowl',
      cat: 'food',
      style: 'line',
      tags: 'noodles food restaurant catering',
      d: 'M3 11.5h18c0 4.7-3.8 8.5-8.5 8.5h-1C6.8 20 3 16.2 3 11.5zM8 20.5h8M8.5 8c-.8-1 .8-2 0-3.5M12 8c-.8-1 .8-2 0-3.5M15.5 8c-.8-1 .8-2 0-3.5'
    },
    {
      id: 'lightbulb',
      zh: '灯泡',
      en: 'Light bulb',
      cat: 'creative',
      style: 'line',
      tags: 'idea education consulting tech design',
      d: 'M9 18.5h6M10 21.5h4M12 2.5a6.5 6.5 0 0 0-4.1 11.5c.8.7 1.1 1.5 1.1 2.5v.5h6v-.5c0-1 .3-1.8 1.1-2.5A6.5 6.5 0 0 0 12 2.5z'
    },
    {
      id: 'users',
      zh: '人群',
      en: 'People',
      cat: 'symbol',
      style: 'line',
      tags: 'community club hr education social',
      d: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7zM2.5 20.5c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.7c2.1.6 3.5 2.6 3.5 5.8'
    },
    {
      id: 'sparkle',
      zh: '闪光',
      en: 'Sparkle',
      cat: 'symbol',
      style: 'solid',
      tags: 'beauty cleaning new magic design',
      d: 'M12 2.5Q13.2 10.8 21.5 12Q13.2 13.2 12 21.5Q10.8 13.2 2.5 12Q10.8 10.8 12 2.5Z'
    },
    {
      id: 'cart',
      zh: '购物车',
      en: 'Cart',
      cat: 'business',
      style: 'line',
      tags: 'retail supermarket shop ecommerce',
      d: 'M2.5 3.5h2.2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L20.5 7H5.6M9.5 20.5a1.25 1.25 0 1 0 0-2.5a1.25 1.25 0 1 0 0 2.5zM17 20.5a1.25 1.25 0 1 0 0-2.5a1.25 1.25 0 1 0 0 2.5z'
    },
    {
      id: 'store',
      zh: '店铺',
      en: 'Store',
      cat: 'business',
      style: 'line',
      tags: 'shop retail local mall food',
      d: 'M3.5 9.5L5 4h14l1.5 5.5M3.5 9.5a2.8 2.8 0 0 0 5.6 0a2.8 2.8 0 0 0 5.8 0a2.8 2.8 0 0 0 5.6 0M5 12v8.5h14V12M10 20.5V15h4v5.5'
    },
    {
      id: 'compass',
      zh: '指南针',
      en: 'Compass',
      cat: 'life',
      style: 'line',
      tags: 'travel outdoor consulting education',
      d: 'M12 21.5a9.5 9.5 0 1 0 0-19a9.5 9.5 0 1 0 0 19zM15.5 8.5l-2 5-5 2 2-5 5-2z'
    },
    {
      id: 'bike',
      zh: '自行车',
      en: 'Bicycle',
      cat: 'life',
      style: 'line',
      tags: 'sport delivery outdoor travel',
      d: 'M5.5 18.5a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7zM18.5 18.5a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7zM5.5 15l4-7h6M18.5 15l-3-7M9.5 8l3 7h-7M12.5 15l3-7M8 5.5h3'
    },
    {
      id: 'cup',
      zh: '饮品杯',
      en: 'Drink cup',
      cat: 'food',
      style: 'line',
      tags: 'drink tea cafe food',
      d: 'M6 7.5h12l-1.5 13a1.5 1.5 0 0 1-1.5 1.3H9a1.5 1.5 0 0 1-1.5-1.3L6 7.5zM5 7.5h14M12 7.5L14.5 2M7 12h10'
    },
    {
      id: 'fish',
      zh: '鱼',
      en: 'Fish',
      cat: 'food',
      style: 'line',
      tags: 'seafood fresh food market pet',
      d: 'M3 12c2.8-4 6.6-5.5 10.5-5.5 3.4 0 6.2 2 8.5 5.5-2.3 3.5-5.1 5.5-8.5 5.5C9.6 17.5 5.8 16 3 12zM3 12L1.5 8.5M3 12l-1.5 3.5M16.5 10.8h.01'
    },
    {
      id: 'medal',
      zh: '奖章',
      en: 'Medal',
      cat: 'symbol',
      style: 'line',
      tags: 'award quality sport education',
      d: 'M12 21.5a6 6 0 1 0 0-12a6 6 0 1 0 0 12zM9 10.3L6 2.5h4l2 4 2-4h4l-3 7.8M12 13l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3 1-2z'
    },
    {
      id: 'phone',
      zh: '手机',
      en: 'Phone',
      cat: 'business',
      style: 'line',
      tags: 'app mobile tech service',
      d: 'M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM11 18.5h2'
    },
    {
      id: 'palette',
      zh: '调色板',
      en: 'Palette',
      cat: 'creative',
      style: 'line',
      tags: 'art design studio education kids',
      d: 'M12 21.5a9.5 9.5 0 1 1 9.5-9.5c0 2.2-1.8 3.5-3.8 3.5h-2.2a1.8 1.8 0 0 0-1.3 3.1 1.6 1.6 0 0 1-1.1 2.9H12zM7.5 11h.01M10 7h.01M14.5 7h.01'
    },
    {
      id: 'cross',
      zh: '十字',
      en: 'Cross',
      cat: 'symbol',
      style: 'line',
      tags: 'health clinic pharmacy medical',
      d: 'M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6z'
    },
    {
      id: 'plane',
      zh: '纸飞机',
      en: 'Paper plane',
      cat: 'life',
      style: 'line',
      tags: 'delivery travel message logistics',
      d: 'M21.5 2.5L10 14M21.5 2.5L14.5 21.5l-4.5-7.5-7.5-4.5 19-7z'
    },
    {
      id: 'umbrella',
      zh: '雨伞',
      en: 'Umbrella',
      cat: 'life',
      style: 'line',
      tags: 'insurance protection weather property',
      d: 'M2.5 12a9.5 9.5 0 0 1 19 0H2.5zM12 12v7a2 2 0 0 1-4 0'
    }
  ];

  const byId = {};
  LIST.forEach((ic) => (byId[ic.id] = ic));
  const bboxCache = {};

  function get(id) {
    return byId[id] || null;
  }

  /** 图标的几何包围盒（24 网格坐标）。线性图标再向外扩半个描边，插入画布时框正好包住可见笔画。 */
  function bounds(id) {
    const ic = byId[id];
    if (!ic) return null;
    if (!bboxCache[id]) {
      const b = Path.bbox(Path.toCommands(ic.d));
      const pad = ic.style === 'line' ? STROKE / 2 : 0;
      bboxCache[id] = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
    }
    // 返回副本：调用方会把它存进元素并修改，不能共享缓存里的对象
    return Object.assign({}, bboxCache[id]);
  }

  /** 按中英文名称、分类、关键词搜索 */
  function search(query, cat) {
    const q = String(query || '')
      .trim()
      .toLowerCase();
    return LIST.filter((ic) => {
      if (cat && cat !== 'all' && ic.cat !== cat) return false;
      if (!q) return true;
      return (
        ic.zh.includes(q) ||
        ic.en.toLowerCase().includes(q) ||
        ic.id.includes(q) ||
        ic.tags.split(' ').some((t) => t.startsWith(q))
      );
    });
  }

  /** 含任一关键词的图标 id */
  function byTags(tags) {
    const set = new Set(tags);
    return LIST.filter((ic) => ic.tags.split(' ').some((t) => set.has(t))).map((ic) => ic.id);
  }

  return { GRID, STROKE, CATEGORIES, LIST, get, bounds, search, byTags };
});
