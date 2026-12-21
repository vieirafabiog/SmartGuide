// ==============================================================================
// Componente: TrainingCard (Card de Treinamento — SIXSYS Core Laranja)
// ==============================================================================

import React, { useEffect, useState } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import { storageService } from '../services/storage.service';
import { RatingStars } from './RatingStars';
import { Training } from '../types/database';

interface TrainingCardProps {
  training: Training;
  onPress: () => void;
  onEditPress?: () => void;
  showAdminActions?: boolean;
  isDownloaded?: boolean;
}

export const TrainingCard: React.FC<TrainingCardProps> = ({
  training,
  onPress,
  onEditPress,
  showAdminActions = false,
  isDownloaded = false,
}) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [resolvedCover, setResolvedCover] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadCover() {
      if (training.cover_url) {
        const uri = await storageService.resolveMediaUrl(training.cover_url);
        if (!cancelled) setResolvedCover(uri);
      } else if (!cancelled) {
        setResolvedCover('');
      }
    }
    void loadCover();
    return () => {
      cancelled = true;
    };
  }, [training.cover_url]);

  const progress = Math.max(0, Math.min(100, training.user_progress ?? 0));
  const isCompleted = progress >= 100;
  const ratingCount = training.rating_count ?? 0;
  const ratingAverage = training.rating_average ?? 0;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.borderLight,
        },
      ]}
    >
      {/* Imagem de Capa */}
      <TouchableOpacity style={styles.imageContainer} onPress={onPress} activeOpacity={0.9}>
        {resolvedCover ? (
          <Image source={{ uri: resolvedCover }} style={styles.coverImage} resizeMode="cover" />
        ) : (
          <View
            style={[
              styles.placeholderCover,
              {
                backgroundColor: theme.primaryLight,
                borderBottomColor: theme.borderLight,
              },
            ]}
          >
            <View
              style={[
                styles.placeholderIconWrap,
                { backgroundColor: theme.surface, borderColor: theme.accentBorder },
              ]}
            >
              <Ionicons name="school-outline" size={26} color={theme.primary} />
            </View>
            <Text style={[styles.placeholderText, { color: theme.onPrimaryContainer }]}>
              SMART GUIDE
            </Text>
          </View>
        )}

        {/* Badge de Status */}
        {training.status !== 'published' && (
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor:
                  training.status === 'draft' ? theme.primary : theme.textMuted,
              },
            ]}
          >
            <Text style={styles.statusBadgeText}>
              {(training.status === 'draft'
                ? t('catalog.statusDraft')
                : t('catalog.statusArchived')
              ).toUpperCase()}
            </Text>
          </View>
        )}

        {/* Badge de Etapas */}
        <View style={styles.stepsBadge}>
          <Ionicons name="layers-outline" size={11} color="#FFF" />
          <Text style={styles.stepsBadgeText}>
            {t('catalog.stepsCount', { count: training.total_steps || 0 })}
          </Text>
        </View>

        {/* Badge de Disponibilidade Offline */}
        {isDownloaded && (
          <View style={[styles.offlineBadge, { backgroundColor: theme.success }]}>
            <Ionicons name="cloud-done" size={11} color="#FFF" />
            <Text style={styles.offlineBadgeText}>{t('catalog.downloadedBadge')}</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Conteúdo */}
      <View style={styles.body}>
        <View style={styles.categoriesRow}>
          {(training.categories || []).slice(0, 2).map((cat) => (
            <View
              key={cat.id}
              style={[
                styles.categoryBadge,
                {
                  backgroundColor: cat.color + '1A',
                  borderColor: cat.color + '44',
                },
              ]}
            >
              <Text style={[styles.categoryBadgeText, { color: cat.color }]}>{cat.name}</Text>
            </View>
          ))}
        </View>

        <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
          {training.title}
        </Text>

        <View style={styles.ratingRow}>
          <RatingStars average={ratingAverage} count={ratingCount} size={13} />
          {ratingCount > 0 ? (
            <>
              <Text style={[styles.ratingScore, { color: theme.primary }]}>
                {ratingAverage.toFixed(1)}
              </Text>
              <Text style={[styles.ratingCount, { color: theme.textSecondary }]}>
                ({ratingCount})
              </Text>
            </>
          ) : (
            <Text style={[styles.ratingEmpty, { color: theme.textMuted }]}>
              {t('training.reviews.noRatingsYet')}
            </Text>
          )}
        </View>

        {/* Barra de Progresso Real */}
        <View style={styles.progressContainer}>
          <View style={[styles.progressBarBackground, { backgroundColor: theme.surfaceHigh }]}>
            <View
              style={[
                styles.progressBarFill,
                {
                  width: `${progress}%`,
                  backgroundColor: isCompleted ? theme.success : theme.primary,
                },
              ]}
            />
          </View>
          <Text
            style={[
              styles.progressText,
              { color: isCompleted ? theme.success : theme.textSecondary },
            ]}
          >
            {isCompleted ? t('training.player.completedBadge') : `${progress}%`}
          </Text>
        </View>

        {/* Ações */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
            onPress={onPress}
            activeOpacity={0.82}
          >
            <Text style={styles.primaryBtnText}>
              {progress > 0 ? t('training.player.continueStudy') : t('training.player.startStudy')}
            </Text>
            <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
          </TouchableOpacity>

          {showAdminActions && onEditPress && (
            <TouchableOpacity
              style={[
                styles.editBtn,
                {
                  borderColor: theme.border,
                  backgroundColor: theme.surfaceLow,
                },
              ]}
              onPress={onEditPress}
              activeOpacity={0.75}
            >
              <Ionicons name="create-outline" size={15} color={theme.text} />
              <Text style={[styles.editBtnText, { color: theme.text }]}>{t('common.edit')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
    marginBottom: 16,
    shadowColor: '#111c2a',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  imageContainer: {
    height: 148,
    width: '100%',
    position: 'relative',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  placeholderCover: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderBottomWidth: 1,
  },
  placeholderIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    fontWeight: '700',
    fontSize: 11,
    letterSpacing: 1.4,
    fontFamily: Platform.OS === 'web' ? '"Roboto Mono", monospace' : undefined,
  },
  statusBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  statusBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  stepsBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(11, 17, 26, 0.76)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  stepsBadgeText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '600',
  },
  offlineBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  offlineBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '700',
  },
  body: {
    padding: 15,
  },
  categoriesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
    minHeight: 22,
  },
  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
  },
  categoryBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21,
    marginBottom: 8,
    minHeight: 42,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 10,
  },
  ratingScore: {
    fontSize: 12,
    fontWeight: '700',
  },
  ratingCount: {
    fontSize: 11,
    fontWeight: '600',
  },
  ratingEmpty: {
    fontSize: 11,
    fontWeight: '500',
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  progressBarBackground: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  progressText: {
    fontSize: 11,
    fontWeight: '700',
    minWidth: 34,
    textAlign: 'right',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 8,
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
