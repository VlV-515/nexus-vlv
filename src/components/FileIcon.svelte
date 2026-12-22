<script lang="ts">
  import { drawing, iconName } from '../lib/file-icons';

  let { path, folder = false, open = false }: { path: string; folder?: boolean; open?: boolean } = $props();
</script>

<img src={drawing(folder ? (open ? 'folder-open' : 'folder') : iconName(path))} alt="" width="16" height="16" draggable="false" />

<style>
  img { flex: none; }
</style>
