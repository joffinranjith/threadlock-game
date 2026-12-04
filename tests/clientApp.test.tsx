// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../client/src/App';
import { createHttpApi } from '../client/src/api';
import { generateVaultForKey } from '@shared/cipherEngine';
import { createHarness, fetchAdapter, TODAY_KEY, type Harness } from './helpers/harness';

const harnesses: Harness[] = [];

function bootClient() {
  const harness = createHarness();
  harnesses.push(harness);
  const api = createHttpApi({ fetcher: fetchAdapter(harness.app) });
  return { harness, api };
}

function todayTargets(): number[] {
  return generateVaultForKey(TODAY_KEY).targets.map((target) => target.index);
}

afterEach(async () => {
  await Promise.all(harnesses.splice(0).map((harness) => harness.close()));
});

describe('THREADLOCK client', () => {
  it('renders identity, meter and 25 interactive vault tiles', async () => {
    const { api } = bootClient();
    render(<App api={api} />);

    const grid = await screen.findByTestId('vault-grid');
    const tiles = within(grid).getAllByTestId(/^tile-/);
    expect(tiles).toHaveLength(25);
    for (const tile of tiles) {
      expect(tile).toBeEnabled();
      expect(tile.getAttribute('aria-label')).toMatch(/^[A-E][1-5] /);
    }

    expect(screen.getByTestId('username')).toHaveTextContent('u/vault_hunter');
    expect(screen.getByTestId('probe-count')).toHaveTextContent('6/6');
    expect(screen.getByTestId('probe-used')).toHaveTextContent('0 used');
    expect(screen.getByTestId('lock-count')).toHaveTextContent('0/4');
    expect(screen.getByTestId('streak-value')).toHaveTextContent('0');
    expect(screen.getByTestId('flair-badge')).toHaveTextContent('Initiate');
    expect(screen.getByTestId('feedback')).toHaveTextContent(/Probe any tile/);
    expect(screen.getByTestId('quick-actions')).toBeInTheDocument();
  });

  it('loads the winning demo, then shows heat overlays, leaderboard and telemetry', async () => {
    const { api } = bootClient();
    const user = userEvent.setup();
    render(<App api={api} />);
    await screen.findByTestId('vault-grid');

    await user.click(screen.getByTestId('load-demo'));

    const drawer = await screen.findByTestId('endgame-drawer', {}, { timeout: 5000 });
    expect(within(drawer).getByTestId('endgame-headline')).toHaveTextContent('VAULT BREACHED');

    await waitFor(() => {
      expect(screen.getByTestId('probe-count')).toHaveTextContent('2/6');
    });
    expect(screen.getByTestId('probe-used')).toHaveTextContent('4 used');
    expect(screen.getByTestId('lock-count')).toHaveTextContent('4/4');
    // The demo primes a two-day streak so the win visibly upgrades the flair tier.
    expect(screen.getByTestId('streak-value')).toHaveTextContent('3');
    expect(within(drawer).getByTestId('flair-notice')).toHaveTextContent(/Signal Runner equipped/);

    const leaderboard = within(drawer).getByTestId('leaderboard');
    expect(within(leaderboard).getAllByRole('listitem')).toHaveLength(1);

    const tiles = screen.getAllByTestId(/^tile-/);
    const withHeat = tiles.filter((tile) => /probed by \d+/.test(tile.getAttribute('aria-label') ?? ''));
    expect(withHeat.length).toBeGreaterThan(0);

    // Seed a full community board, then re-run the demo for a 5-player leaderboard.
    await user.click(within(drawer).getByRole('button', { name: /Back to grid/ }));
    await user.click(screen.getByRole('button', { name: /Seed community/ }));
    await waitFor(() => {
      expect(screen.getByTestId('probe-count')).toHaveTextContent('2/6');
    });
    const seededDrawer = screen.queryByTestId('endgame-drawer');
    if (seededDrawer) {
      expect(
        within(within(seededDrawer).getByTestId('leaderboard')).getAllByRole('listitem'),
      ).toHaveLength(5);
    }
  });

  it('plays a full round from first probe to victory and posts the signal card', async () => {
    const { api } = bootClient();
    const user = userEvent.setup();
    render(<App api={api} />);
    await screen.findByTestId('vault-grid');

    const targets = todayTargets();
    for (let index = 0; index < targets.length; index += 1) {
      await user.click(screen.getByTestId(`tile-${targets[index]}`));
      await waitFor(() => {
        expect(screen.getByTestId('probe-count')).toHaveTextContent(`${5 - index}/6`);
        expect(screen.getByTestId('probe-used')).toHaveTextContent(`${index + 1} used`);
      });
    }

    const drawer = await screen.findByTestId('endgame-drawer');
    expect(within(drawer).getByTestId('endgame-headline')).toHaveTextContent('VAULT BREACHED');
    expect(within(drawer).getByTestId('share-preview')).toHaveTextContent(/THREADLOCK/);
    expect(within(drawer).getByTestId('share-preview')).not.toHaveTextContent(/[A-E][1-5]/);
    expect(within(drawer).getByTestId('flair-notice')).toHaveTextContent(/flair/i);

    await user.click(within(drawer).getByTestId('post-signal-card'));
    const notice = await within(drawer).findByTestId('share-notice');
    expect(notice).toHaveTextContent(/staged|posted/i);
    expect(within(drawer).getByTestId('share-preview')).toHaveTextContent('VAULT BREACHED');
  });

  it('supports keyboard quick actions and arrow-key cursor movement', async () => {
    const { api } = bootClient();
    const user = userEvent.setup();
    render(<App api={api} />);
    await screen.findByTestId('vault-grid');

    await user.keyboard('3');
    expect(await screen.findByTestId('rules')).toBeInTheDocument();

    await user.keyboard('3');
    await waitFor(() => {
      expect(screen.queryByTestId('rules')).not.toBeInTheDocument();
    });

    await user.keyboard('{ArrowRight}');
    const focusedTile = screen.getByTestId('tile-13');
    expect(focusedTile.className).toContain('tile--focused');
  });
});
