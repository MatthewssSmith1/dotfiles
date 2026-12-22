local treesitter = { "nvim-treesitter/nvim-treesitter", opts = { ensure_installed = { "css" } } }
if vim.env.DOTFILES_NVIM_PROVISIONING == "1" then
  -- The default build is an unawaited :TSUpdate, which races the awaited parser
  -- update in config.dotfiles_provision.
  treesitter.build = false
end

return {
  { "nvim-neo-tree/neo-tree.nvim", opts = { window = { width = 25 } } },
  { "folke/snacks.nvim", opts = { scroll = { enabled = false } } },
  treesitter,
  {
    "iamcco/markdown-preview.nvim",
    build = function()
      -- Upstream's async install() returns before its terminal download exits.
      require("lazy").load({ plugins = { "markdown-preview.nvim" } })
      vim.fn["mkdp#util#install_sync"](true)
      if vim.v.shell_error ~= 0 then
        error("markdown-preview.nvim binary installation failed")
      end
    end,
  },
}
